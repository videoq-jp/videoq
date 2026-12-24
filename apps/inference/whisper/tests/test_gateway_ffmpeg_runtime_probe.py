import importlib.util
import json
from pathlib import Path
import subprocess
import sys

import pytest

PATH = Path(__file__).resolve().parents[1] / 'security/verify_ffmpeg.py'
spec = importlib.util.spec_from_file_location('gateway_ffmpeg_probe', PATH)
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)
VEX_PATH = 'apps/inference/whisper/security/ffmpeg-filters.openvex.json'
DISABLED_FILTER_CVES = ['CVE-2026-151019', 'CVE-2026-151021', 'CVE-2026-151025', 'CVE-2026-151029', 'CVE-2026-151034',
                        'CVE-2026-151035', 'CVE-2026-151036', 'CVE-2026-151040', 'CVE-2026-151041', 'CVE-2026-151042']


def inventory():
    return {'protocols': 'Supported file protocols:\nInput:\nfile\npipe\nOutput:\nfile\npipe\n',
            'demuxers': ' D wav WAV / WAVE', 'configuration': ('--disable-network --disable-demuxer=rtsp --disable-filters --enable-filter='
                              + ','.join(probe.ENABLED_FILTERS) + ' --disable-filter=' + ','.join(probe.DISABLED_FILTERS)),
            'source': f'Source: https://ffmpeg.org/releases/ffmpeg-{probe.VERSION}.tar.xz\nSHA256: {probe.SOURCE_SHA256}\n',
            'versions': {name: f'{name} version {probe.VERSION} Copyright' for name in ['ffmpeg', 'ffprobe']},
            'filters': 'Filters:\n  T.. = Timeline support\n ------\n' + ''.join(
                f' ... {name:<16} A->A       Filter\n' for name in probe.REQUIRED_FILTERS)}


def test_gateway_build_probe_and_required_inventory_share_the_fixed_source_identity():
    docker = PATH.parents[1].joinpath('Dockerfile').read_text()
    assert f'ARG FFMPEG_VERSION={probe.VERSION}\n' in docker
    assert f'ARG FFMPEG_SHA256={probe.SOURCE_SHA256}\n' in docker
    assert ' --disable-filter=' + ','.join(probe.DISABLED_FILTERS) + ' ' in docker
    assert ' --disable-filters --enable-filter=' + ','.join(probe.ENABLED_FILTERS) + ' ' in docker.replace('\\\n       ', ' ')
    # Every filter the gateway or its verification needs is allowlisted; none of the disabled ones is.
    assert set(probe.REQUIRED_FILTERS) <= set(probe.ENABLED_FILTERS)
    assert not set(probe.DISABLED_FILTERS) & probe.ALLOWED_FILTERS
    assert tuple(map(int, probe.VERSION.split('.'))) >= (9, 1)
    probe.check_inventory(**inventory())
    policy = json.loads(PATH.with_name('cpu-grype.json').read_text())
    # Shortened from 2027-03-16 so the temporary glibc assessment lapses on time (#2182).
    assert policy['expiresAt'] == '2027-01-05T00:00:00Z'
    glibc_vex = 'apps/inference/whisper/security/glibc-catopen.openvex.json'
    sqlite_vex = 'apps/inference/whisper/security/sqlite-fts5.openvex.json'
    assert policy['vex'] == [VEX_PATH, glibc_vex, sqlite_vex]
    # The temporary glibc assessment covers exactly one CVE.
    glibc = json.loads(PATH.parents[4].joinpath(glibc_vex).read_text())['statements']
    assert [s['vulnerability']['name'] for s in glibc] == ['CVE-2026-146837']
    # The temporary SQLite FTS5 assessment covers exactly two CVEs in the one Wolfi build (#2182).
    sqlite = json.loads(PATH.parents[4].joinpath(sqlite_vex).read_text())['statements']
    assert [s['vulnerability']['name'] for s in sqlite] == ['CVE-2026-154739', 'CVE-2026-154740']
    for statement in sqlite:
        assert statement['products'] == [{'@id': f'pkg:apk/wolfi/sqlite-libs@3.55.0-r0?arch={arch}&distro=wolfi-20230201'}
                                         for arch in ('x86_64', 'aarch64')]
        assert (statement['status'], statement['justification']) == ('not_affected', 'vulnerable_code_not_in_execute_path')
        assert statement['expiresAt'] <= policy['expiresAt']
    statements = json.loads(PATH.parents[4].joinpath(VEX_PATH).read_text())['statements']
    # The assessment covers exactly the filters the build removes, for this one version only.
    assert sorted(s['vulnerability']['name'] for s in statements) == sorted(DISABLED_FILTER_CVES)
    for statement in statements:
        assert statement['products'] == [{'@id': 'pkg:generic/ffmpeg@' + probe.VERSION}]
        assert (statement['status'], statement['justification']) == ('not_affected', 'vulnerable_code_not_present')
        assert ' --disable-filter=' + ','.join(probe.DISABLED_FILTERS) + ', ' in statement['impact_statement']
    assert policy['requiredPackages'] == [{'name': 'ffmpeg', 'version': probe.VERSION, 'type': 'binary',
        'purl': 'pkg:generic/ffmpeg@' + probe.VERSION, 'foundBy': 'elf-binary-package-cataloger',
        'locations': ['/usr/local/bin/ffmpeg', '/usr/local/bin/ffprobe']}]


@pytest.mark.parametrize('change', ['network_protocol', 'missing_protocol', 'rtsp', 'flags', 'source', 'version',
                                    'filter_flag', 'disabled_filter', 'required_filter', 'no_filters',
                                    'allowlist_flag', 'enabled_filter_flag', 'unlisted_filter'])
def test_network_capabilities_and_unreviewed_gateway_binaries_are_rejected(change):
    values = inventory()
    if change == 'network_protocol': values['protocols'] += 'https\n'
    elif change == 'missing_protocol': values['protocols'] = values['protocols'].replace('pipe\n', '')
    elif change == 'rtsp': values['demuxers'] += '\n D rtsp RTSP input'
    elif change == 'flags': values['configuration'] = '--enable-network --disable-demuxer=rtsp'
    elif change == 'source': values['source'] = values['source'].replace(probe.SOURCE_SHA256, '0' * 64)
    elif change == 'version': values['versions']['ffprobe'] = 'ffprobe version 9.0.2 Copyright'
    elif change == 'filter_flag': values['configuration'] = values['configuration'].replace(',waveform', '')
    elif change == 'disabled_filter': values['filters'] += ' T.. waveform         V->V       Video waveform monitor.\n'
    elif change == 'required_filter': values['filters'] = values['filters'].replace(' dynaudnorm ', ' dynaudnormx ')
    elif change == 'no_filters': del values['filters']
    elif change == 'allowlist_flag': values['configuration'] = values['configuration'].replace('--disable-filters ', '')
    elif change == 'enabled_filter_flag': values['configuration'] = values['configuration'].replace(',testsrc', '')
    elif change == 'unlisted_filter': values['filters'] += ' T.. showwaves        A->V       Convert input audio to a video output.\n'
    with pytest.raises(RuntimeError):
        probe.check_inventory(**values)


def test_gateway_network_rejection_survives_python_optimization():
    script = f'''import importlib.util
s=importlib.util.spec_from_file_location('probe',{str(PATH)!r})
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
m.check_inventory('https','','','',{{}})
'''
    result = subprocess.run([sys.executable, '-O', '-c', script], capture_output=True, text=True, timeout=30)
    assert result.returncode != 0
    assert 'Unexpected gateway FFmpeg protocol' in result.stderr
