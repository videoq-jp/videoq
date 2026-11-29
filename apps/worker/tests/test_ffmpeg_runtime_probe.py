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


def inventory():
    return {
        'protocols': 'Supported file protocols:\nInput:\nfile\npipe\nhttp\nhttps\ntcp\ntls\nOutput:\nfile\npipe\n',
        'demuxers': ' D wav             WAV / WAVE (Waveform Audio)',
        'configuration': '--disable-demuxer=rtsp,sdp,rtp --disable-muxer=rtsp,rtp,rtp_mpegts',
        'source': f'Source: https://ffmpeg.org/releases/ffmpeg-{probe.VERSION}.tar.xz\nSHA256: {probe.SOURCE_SHA256}\n',
        'versions': {name: f'{name} version {probe.VERSION} Copyright' for name in ['ffmpeg', 'ffprobe']},
    }


def test_source_pin_matches_the_actual_build_and_excludes_the_affected_release():
    docker = PATH.parents[1].joinpath('Dockerfile.onprem').read_text()
    assert f'ARG FFMPEG_VERSION={probe.VERSION}\n' in docker
    assert f'ARG FFMPEG_SHA256={probe.SOURCE_SHA256}\n' in docker
    assert tuple(map(int, probe.VERSION.split('.'))) >= (9, 1)
    probe.check_inventory(**inventory())
    policy = json.loads(PATH.with_name('grype.json').read_text())
    assert not policy.get('vex') and not policy.get('expiresAt')
    assert policy['requiredPackages'] == [{
        'name': 'ffmpeg', 'version': probe.VERSION, 'type': 'binary',
        'purl': 'pkg:generic/ffmpeg@' + probe.VERSION, 'foundBy': 'elf-binary-package-cataloger',
        'locations': ['/usr/local/bin/ffmpeg', '/usr/local/bin/ffprobe'],
    }]


@pytest.mark.parametrize('change', ['extra_protocol', 'missing_protocol', 'rtsp', 'flags', 'source', 'version'])
def test_incomplete_or_unreviewed_native_media_inventory_is_rejected(change):
    values = inventory()
    if change == 'extra_protocol': values['protocols'] += 'rtmp\n'
    elif change == 'missing_protocol': values['protocols'] = values['protocols'].replace('https\n', '')
    elif change == 'rtsp': values['demuxers'] += '\n D rtsp RTSP input'
    elif change == 'flags': values['configuration'] = '--enable-demuxer=rtsp'
    elif change == 'source': values['source'] = values['source'].replace(probe.SOURCE_SHA256, '0' * 64)
    elif change == 'version': values['versions']['ffprobe'] = 'ffprobe version 9.0.2 Copyright'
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
