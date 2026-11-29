"""Verify the pinned Lambda FFmpeg build, receipt and actual CPU media I/O."""
import hashlib
import json
from pathlib import Path
import platform
import shutil
import subprocess

from verify_ffmpeg import http_range_roundtrip, require, run


def verify():
    pins = json.loads(Path(__file__).with_name('pins.json').read_text())
    architecture = {'aarch64': 'arm64', 'arm64': 'arm64', 'x86_64': 'amd64', 'AMD64': 'amd64'}.get(platform.machine())
    require(architecture in pins['architectures'], 'Unsupported Lambda media architecture')
    pin = pins['architectures'][architecture]
    receipt = json.loads(Path('/usr/share/doc/videoq-ffmpeg/source.json').read_text())
    require(receipt.get('architecture') == architecture and receipt.get('archiveSha256') == pin['archiveSha256'],
            'Unreviewed native media archive receipt')
    package = receipt.get('package', {})
    for key in ['version', 'buildVersion', 'upstreamRelease']:
        require(package.get(key) == pins[key], 'Unexpected native media ' + key)
    require(package.get('commit') == pins['sourceCommit'] and package.get('license') == pins['license'],
            'Unexpected native media source or license')
    license_data = Path('/usr/share/doc/videoq-ffmpeg/LICENSE.txt').read_bytes()
    require(hashlib.sha256(license_data).hexdigest() == 'da7eabb7bafdf7d3ae5e9f223aa5bdc1eece45ac569dc21b3b037520b4464768',
            'Supplier LGPL notice differs')
    binaries = {}
    for name in ['ffmpeg', 'ffprobe']:
        path = Path(shutil.which(name)).resolve()
        require(path == Path('/usr/local/bin') / name, 'Unexpected Lambda native media path')
        upstream = receipt.get('binaries', {}).get(name, {})
        require(upstream.get('upstreamSha256') == pin[name + 'Sha256']
                and upstream.get('allocatedSectionsUnchanged') is True, 'Invalid native packaging receipt')
        checksum = hashlib.sha256(path.read_bytes()).hexdigest()
        require(checksum == upstream.get('packagedSha256'), 'Loaded native media checksum differs')
        version = subprocess.check_output([str(path), '-version'], text=True, timeout=30).splitlines()[0]
        require(version.startswith(name + ' version ' + pins['buildVersion'] + '-'), 'Unexpected native build version')
        binaries[name] = {'version': version, 'sha256': checksum}

    av1 = run('ffmpeg', '-f', 'lavfi', '-i', 'testsrc=size=32x32:rate=1:duration=1',
              '-c:v', 'libaom-av1', '-cpu-used', '8', '-threads', '1', '-frames:v', '1', '-f', 'ivf', 'pipe:1')
    png = run('ffmpeg', '-c:v', 'libdav1d', '-i', 'pipe:0', '-frames:v', '1',
              '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1', input=av1)
    require(png.startswith(b'\x89PNG\r\n\x1a\n'), 'AV1 CPU decoding/frame extraction failed')
    mp4 = run('ffmpeg', '-f', 'lavfi', '-i', 'testsrc=size=32x32:rate=2:duration=1',
              '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:v', 'libopenh264', '-c:a', 'aac',
              '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1')
    frame = run('ffmpeg', '-i', 'pipe:0', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1', input=mp4)
    audio = run('ffmpeg', '-i', 'pipe:0', '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', 'pipe:1', input=mp4)
    require(frame.startswith(b'\x89PNG\r\n\x1a\n') and audio[:4] == b'RIFF' and len(audio) > 16000,
            'H264/AAC MP4 audio/frame extraction failed')
    mp3 = run('ffmpeg', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=0.1',
              '-acodec', 'mp3', '-f', 'mp3', 'pipe:1')
    wav = run('ffmpeg', '-i', 'pipe:0', '-f', 'wav', 'pipe:1', input=mp3)
    require(wav[:4] == b'RIFF' and len(wav) > 100, 'MP3 encode/decode failed')
    requests = http_range_roundtrip()
    return {'architecture': architecture, 'sourceCommit': pins['sourceCommit'],
            'archiveSha256': pin['archiveSha256'], 'binaries': binaries,
            'checks': ['AV1 CPU encode/decode/frame', 'H264/AAC MP4 audio/frame', 'MP3 encode/decode',
                       'HTTP probe/range/seek/clip'], 'httpRequests': requests}


if __name__ == '__main__':
    print(json.dumps(verify(), indent=2))
