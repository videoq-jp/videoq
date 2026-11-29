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


def inventory():
    return {'protocols': 'Supported file protocols:\nInput:\nfile\npipe\nOutput:\nfile\npipe\n',
            'demuxers': ' D wav WAV / WAVE', 'configuration': '--disable-network --disable-demuxer=rtsp',
            'source': f'Source: https://ffmpeg.org/releases/ffmpeg-{probe.VERSION}.tar.xz\nSHA256: {probe.SOURCE_SHA256}\n',
            'versions': {name: f'{name} version {probe.VERSION} Copyright' for name in ['ffmpeg', 'ffprobe']}}


def test_gateway_build_probe_and_required_inventory_share_the_fixed_source_identity():
    docker = PATH.parents[1].joinpath('Dockerfile').read_text()
    assert f'ARG FFMPEG_VERSION={probe.VERSION}\n' in docker
    assert f'ARG FFMPEG_SHA256={probe.SOURCE_SHA256}\n' in docker
    assert tuple(map(int, probe.VERSION.split('.'))) >= (9, 1)
    probe.check_inventory(**inventory())
    policy = json.loads(PATH.with_name('cpu-grype.json').read_text())
    assert not policy.get('vex') and not policy.get('expiresAt')
    assert policy['requiredPackages'] == [{'name': 'ffmpeg', 'version': probe.VERSION, 'type': 'binary',
        'purl': 'pkg:generic/ffmpeg@' + probe.VERSION, 'foundBy': 'elf-binary-package-cataloger',
        'locations': ['/usr/local/bin/ffmpeg', '/usr/local/bin/ffprobe']}]


@pytest.mark.parametrize('change', ['network_protocol', 'missing_protocol', 'rtsp', 'flags', 'source', 'version'])
def test_network_capabilities_and_unreviewed_gateway_binaries_are_rejected(change):
    values = inventory()
    if change == 'network_protocol': values['protocols'] += 'https\n'
    elif change == 'missing_protocol': values['protocols'] = values['protocols'].replace('pipe\n', '')
    elif change == 'rtsp': values['demuxers'] += '\n D rtsp RTSP input'
    elif change == 'flags': values['configuration'] = '--enable-network --disable-demuxer=rtsp'
    elif change == 'source': values['source'] = values['source'].replace(probe.SOURCE_SHA256, '0' * 64)
    elif change == 'version': values['versions']['ffprobe'] = 'ffprobe version 9.0.2 Copyright'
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
