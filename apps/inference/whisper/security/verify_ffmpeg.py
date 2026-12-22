"""Verify the actual local-only FFmpeg version, source and media processing."""
import hashlib
import json
from pathlib import Path
import shlex
import shutil
import subprocess

VERSION = '9.1'
SOURCE_SHA256 = '1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433'
# FFmpeg 9.1 filters with unfixed heap writes (CVE-2026-151019/151021/151025/151029/151034/
# 151035/151036/151040/151041/151042). The gateway never builds them into a filter graph.
DISABLED_FILTERS = ('adrawgraph', 'dctdnoiz', 'drawgraph', 'headphone', 'removelogo',
                    'showfreqs', 'showvolume', 'stereo3d', 'v360', 'waveform')
# Filters the transcription gateway uses; removing them would break decoding.
REQUIRED_FILTERS = ('aresample', 'dynaudnorm')
# Allowlist: the build disables every filter and enables only these. They are the gateway's
# `aresample`/`dynaudnorm`, the buffer/format plumbing a filter graph needs, `scale` for pixel
# format conversion, and the sources this verification uses to create test media.
ENABLED_FILTERS = ('abuffer', 'abuffersink', 'aformat', 'anull', 'aresample', 'buffer', 'buffersink',
                   'color', 'dynaudnorm', 'format', 'null', 'scale', 'sine', 'testsrc')
# FFmpeg's configure pulls these in as dependencies of the filters above (observed with 9.1).
DEPENDENCY_FILTERS = ('alphamerge', 'atrim', 'crop', 'hflip', 'rotate', 'transpose', 'trim', 'vflip')
ALLOWED_FILTERS = frozenset(ENABLED_FILTERS + DEPENDENCY_FILTERS)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(binary, *args, input=None):
    return subprocess.check_output([binary, '-hide_banner', '-v', 'error', *args], input=input, timeout=30)


def filter_names(filters):
    """Names from `ffmpeg -filters` rows such as ` ... aresample  A->A  Resample audio data`."""
    return {parts[1] for parts in (line.split() for line in filters.splitlines())
            if len(parts) >= 3 and '->' in parts[2]}


def check_inventory(protocols, demuxers, configuration, source, versions, filters=None):
    enabled = {line.strip() for line in protocols.splitlines()}
    require(enabled <= {'Supported file protocols:', 'Input:', 'Output:', 'file', 'pipe', ''}, 'Unexpected gateway FFmpeg protocol')
    require({'file', 'pipe'} <= enabled, 'Missing required local media protocol')
    require(not any(line.split()[-1:] == ['rtsp'] or 'RTSP input' in line for line in demuxers.splitlines()), 'RTSP demuxer must remain disabled')
    flags = shlex.split(configuration)
    require('--disable-network' in flags and '--disable-demuxer=rtsp' in flags, 'Missing local-only media build configuration')
    require('--disable-filter=' + ','.join(DISABLED_FILTERS) in flags, 'Missing disabled-filter build configuration')
    require('--disable-filters' in flags and '--enable-filter=' + ','.join(ENABLED_FILTERS) in flags,
            'Missing filter allowlist build configuration')
    present = filter_names(filters or '')
    require(present <= ALLOWED_FILTERS, 'Unexpected media filter outside the allowlist')
    require(set(REQUIRED_FILTERS) <= present, 'Missing required media filter')
    require(not present & set(DISABLED_FILTERS), 'Filters with unfixed vulnerabilities must remain disabled')
    require('Source: https://ffmpeg.org/releases/ffmpeg-' + VERSION + '.tar.xz' in source
            and 'SHA256: ' + SOURCE_SHA256 in source, 'Unreviewed gateway FFmpeg source')
    for binary in ['ffmpeg', 'ffprobe']:
        require(versions[binary].startswith(binary + ' version ' + VERSION + ' '), 'Unexpected ' + binary + ' version')


def verify():
    versions = {name: subprocess.check_output([name, '-version'], text=True, timeout=30).splitlines()[0] for name in ['ffmpeg', 'ffprobe']}
    protocols = subprocess.check_output(['ffmpeg', '-hide_banner', '-protocols'], text=True, timeout=30)
    demuxers = subprocess.check_output(['ffmpeg', '-hide_banner', '-demuxers'], text=True, timeout=30)
    configuration = subprocess.check_output(['ffmpeg', '-hide_banner', '-buildconf'], text=True, timeout=30)
    filters = subprocess.check_output(['ffmpeg', '-hide_banner', '-filters'], text=True, timeout=30)
    source = Path('/usr/share/doc/videoq-ffmpeg/source').read_text()
    check_inventory(protocols, demuxers, configuration, source, versions, filters)
    binaries = {}
    for name in ['ffmpeg', 'ffprobe']:
        path = Path(shutil.which(name)).resolve()
        require(path == Path('/usr/local/bin') / name, 'Unexpected native gateway media binary path')
        binaries[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    wav = run('ffmpeg', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=0.01', '-f', 'wav', 'pipe:1')
    require(wav[:4] == b'RIFF' and len(wav) > 44, 'WAV output failed')
    png = run('ffmpeg', '-f', 'lavfi', '-i', 'color=size=16x16', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1')
    require(png.startswith(b'\x89PNG\r\n\x1a\n'), 'PNG output failed')
    mp3 = run('ffmpeg', '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=0.1', '-acodec', 'mp3', '-f', 'mp3', 'pipe:1')
    require(len(mp3) > 100, 'MP3 output failed')
    decoded_mp3 = run('ffmpeg', '-i', 'pipe:0', '-f', 'wav', 'pipe:1', input=mp3)
    require(decoded_mp3[:4] == b'RIFF' and len(decoded_mp3) > 100, 'MP3 decoding failed')
    mp4 = run('ffmpeg', '-f', 'lavfi', '-i', 'testsrc=size=32x32:rate=2:duration=1',
              '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:v', 'mpeg4', '-c:a', 'aac',
              '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1')
    audio = run('ffmpeg', '-i', 'pipe:0', '-vn', '-ac', '1', '-ar', '16000', '-f', 'wav', 'pipe:1', input=mp4)
    require(audio[:4] == b'RIFF' and len(audio) > 16000, 'MP4 audio extraction failed')
    frame = run('ffmpeg', '-i', 'pipe:0', '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1', input=mp4)
    require(frame.startswith(b'\x89PNG\r\n\x1a\n'), 'MP4 frame extraction failed')
    return {'version': VERSION, 'sourceSha256': SOURCE_SHA256, 'versions': versions, 'binarySha256': binaries,
            'mediaChecks': ['WAV', 'MP3 encode/decode', 'PNG', 'MP4 audio/frame extraction'], 'networkProtocols': []}


if __name__ == '__main__':
    print(json.dumps(verify(), indent=2))
