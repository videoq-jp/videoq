import importlib.util
import json
from pathlib import Path
import subprocess
import sys

import pytest

PATH = Path(__file__).resolve().parents[1] / 'security/verify_ffmpeg.py'
spec = importlib.util.spec_from_file_location('ffmpeg_runtime_probe', PATH)
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)
VEX_PATH = 'apps/worker/security/ffmpeg-filters.openvex.json'
DISABLED_FILTER_CVES = ['CVE-2026-151019', 'CVE-2026-151021', 'CVE-2026-151025', 'CVE-2026-151029', 'CVE-2026-151034',
                        'CVE-2026-151035', 'CVE-2026-151036', 'CVE-2026-151040', 'CVE-2026-151041', 'CVE-2026-151042']


def inventory():
    return {
        'protocols': 'Supported file protocols:\nInput:\nfile\npipe\nhttp\nhttps\ntcp\ntls\nOutput:\nfile\npipe\n',
        'demuxers': ' D wav             WAV / WAVE (Waveform Audio)',
        'configuration': '--disable-demuxer=rtsp,sdp,rtp --disable-muxer=rtsp,rtp,rtp_mpegts '
                         '--disable-filter=' + ','.join(probe.DISABLED_FILTERS),
        'source': f'Source: https://ffmpeg.org/releases/ffmpeg-{probe.VERSION}.tar.xz\nSHA256: {probe.SOURCE_SHA256}\n',
        'versions': {name: f'{name} version {probe.VERSION} Copyright' for name in ['ffmpeg', 'ffprobe']},
        'filters': 'Filters:\n  T.. = Timeline support\n ------\n' + ''.join(
            f' ... {name:<16} V->V       Filter\n' for name in probe.REQUIRED_FILTERS),
    }


def test_source_pin_matches_the_actual_build_and_excludes_the_affected_release():
    docker = PATH.parents[1].joinpath('Dockerfile.onprem').read_text()
    assert f'ARG FFMPEG_VERSION={probe.VERSION}\n' in docker
    assert f'ARG FFMPEG_SHA256={probe.SOURCE_SHA256}\n' in docker
    assert ' --disable-filter=' + ','.join(probe.DISABLED_FILTERS) + ' ' in docker
    assert tuple(map(int, probe.VERSION.split('.'))) >= (9, 1)
    probe.check_inventory(**inventory())
    policy = json.loads(PATH.with_name('grype.json').read_text())
    # Kept short of 2027-03-16 so the temporary SQLite FTS5 assessment lapses on time (#2182);
    # renewed for 14 days after the 2026-12-26 re-check.
    assert policy['expiresAt'] == '2027-01-19T14:00:00Z'
    sqlite_vex = 'apps/worker/security/sqlite-fts5.openvex.json'
    # 2026-12-30 interim: Wolfi busybox has no httpd applet (CVE-2026-157324), exact purls only.
    busybox_vex = 'apps/worker/security/wolfi-busybox.openvex.json'
    assert policy['vex'] == [VEX_PATH, sqlite_vex, busybox_vex]
    busybox = json.loads(PATH.parents[3].joinpath(busybox_vex).read_text())['statements']
    assert [(s['vulnerability']['name'], s['status'], s['justification']) for s in busybox] == [
        ('CVE-2026-157324', 'not_affected', 'vulnerable_code_not_present')]
    assert busybox[0]['products'] == [
        {'@id': f'pkg:apk/wolfi/busybox@1.38.0-r4?arch={arch}&distro=wolfi-20230201'} for arch in ('x86_64', 'aarch64')]
    # The temporary SQLite FTS5 assessment covers exactly two CVEs for sqlite-libs 3.55.0-r0 only.
    sqlite = json.loads(PATH.parents[3].joinpath(sqlite_vex).read_text())['statements']
    assert [s['vulnerability']['name'] for s in sqlite] == ['CVE-2026-154739', 'CVE-2026-154740']
    for statement in sqlite:
        assert statement['products'] == [
            {'@id': f'pkg:apk/wolfi/sqlite-libs@3.55.0-r0?arch={arch}&distro=wolfi-20230201'}
            for arch in ('x86_64', 'aarch64')
        ]
    statements = json.loads(PATH.parents[3].joinpath(VEX_PATH).read_text())['statements']
    # The assessment covers exactly the filters the build removes, for this one version only.
    assert sorted(s['vulnerability']['name'] for s in statements) == sorted(DISABLED_FILTER_CVES)
    for statement in statements:
        assert statement['products'] == [{'@id': 'pkg:generic/ffmpeg@' + probe.VERSION}]
        assert (statement['status'], statement['justification']) == ('not_affected', 'vulnerable_code_not_present')
        assert ' --disable-filter=' + ','.join(probe.DISABLED_FILTERS) + ', ' in statement['impact_statement']
    assert policy['requiredPackages'] == [{
        'name': 'ffmpeg', 'version': probe.VERSION, 'type': 'binary',
        'purl': 'pkg:generic/ffmpeg@' + probe.VERSION, 'foundBy': 'elf-binary-package-cataloger',
        'locations': ['/usr/local/bin/ffmpeg', '/usr/local/bin/ffprobe'],
    }]


LAMBDA_VEX_PATH = 'apps/worker/security/ffmpeg-filters-lambda.openvex.json'


def test_lambda_assessment_is_scoped_to_the_prebuilt_binary_and_expires():
    root = PATH.parents[3]
    statements = json.loads(root.joinpath(LAMBDA_VEX_PATH).read_text())['statements']
    assert sorted(s['vulnerability']['name'] for s in statements) == sorted(DISABLED_FILTER_CVES)
    for statement in statements:
        assert statement['products'] == [{'@id': 'pkg:generic/ffmpeg@' + probe.VERSION}]
        assert (statement['status'], statement['justification']) == ('not_affected', 'vulnerable_code_not_in_execute_path')
    for name in ['candidate-grype.json', 'production-grype.json']:
        policy = json.loads(PATH.with_name(name).read_text())
        assert LAMBDA_VEX_PATH in policy['vex']
        assert policy['expiresAt'] == '2027-03-16T00:00:00Z'
    # The on-prem build removes the filters, so it must not rely on the weaker execute-path assessment.
    assert LAMBDA_VEX_PATH not in json.loads(PATH.with_name('grype.json').read_text())['vex']


def test_worker_code_never_names_a_filter_covered_by_the_execute_path_assessment():
    """The Lambda assessment holds only while no worker command can build these filters."""
    import re
    worker = PATH.parents[1]
    pattern = re.compile(r'\b(' + '|'.join(probe.DISABLED_FILTERS) + r')\b', re.IGNORECASE)
    sources = [path for path in worker.rglob('*.py')
               if not path.is_relative_to(worker / 'tests') and not path.is_relative_to(worker / 'security')
               and '.venv' not in path.parts]
    assert any(path.name == 'visual_frames.py' for path in sources)
    hits = [f'{path.relative_to(worker)}:{number}' for path in sources
            for number, line in enumerate(path.read_text().splitlines(), 1) if pattern.search(line)]
    assert hits == []


@pytest.mark.parametrize('change', ['extra_protocol', 'missing_protocol', 'rtsp', 'flags', 'source', 'version',
                                    'filter_flag', 'disabled_filter', 'required_filter', 'no_filters'])
def test_incomplete_or_unreviewed_native_media_inventory_is_rejected(change):
    values = inventory()
    if change == 'extra_protocol': values['protocols'] += 'rtmp\n'
    elif change == 'missing_protocol': values['protocols'] = values['protocols'].replace('https\n', '')
    elif change == 'rtsp': values['demuxers'] += '\n D rtsp RTSP input'
    elif change == 'flags': values['configuration'] = '--enable-demuxer=rtsp'
    elif change == 'source': values['source'] = values['source'].replace(probe.SOURCE_SHA256, '0' * 64)
    elif change == 'version': values['versions']['ffprobe'] = 'ffprobe version 9.0.2 Copyright'
    elif change == 'filter_flag': values['configuration'] = values['configuration'].replace(',waveform', '')
    elif change == 'disabled_filter': values['filters'] += ' T.. waveform         V->V       Video waveform monitor.\n'
    elif change == 'required_filter': values['filters'] = values['filters'].replace(' select ', ' selectx ')
    elif change == 'no_filters': del values['filters']
    with pytest.raises(RuntimeError):
        probe.check_inventory(**values)


def test_protocol_rejection_cannot_be_disabled_with_python_optimization():
    script = f'''import importlib.util
import json
s=importlib.util.spec_from_file_location('probe',{str(PATH)!r})
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
m.check_inventory('rtsp','','','',{{}})
'''
    result = subprocess.run([sys.executable, '-O', '-c', script], capture_output=True, text=True, timeout=30)
    assert result.returncode != 0
    assert 'Unexpected FFmpeg protocol' in result.stderr
