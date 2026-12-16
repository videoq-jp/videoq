"""Check the shipped FFmpeg version, bounded protocols and real media/HTTP I/O."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
from pathlib import Path
import re
import shlex
import shutil
import struct
import subprocess
import threading
import wave

VERSION = '9.1'
SOURCE_SHA256 = '1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433'
# FFmpeg 9.1 filters with unfixed heap writes (CVE-2026-151019/151021/151025/151029/151034/
# 151035/151036/151040/151041/151042). The worker never builds them into a filter graph.
DISABLED_FILTERS = ('adrawgraph', 'dctdnoiz', 'drawgraph', 'headphone', 'removelogo',
                    'showfreqs', 'showvolume', 'stereo3d', 'v360', 'waveform')
# Filters the media pipeline uses; removing them would break processing.
REQUIRED_FILTERS = ('aresample', 'scale', 'select', 'settb')


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(binary, *args, input=None):
    return subprocess.check_output([binary, '-hide_banner', '-v', 'error', *args], input=input, timeout=30)


def filter_names(filters):
    """Names from `ffmpeg -filters` rows such as ` T.C select  V->V  Select video frames`."""
    return {parts[1] for parts in (line.split() for line in filters.splitlines())
            if len(parts) >= 3 and '->' in parts[2]}


def check_inventory(protocols, demuxers, configuration, source, versions, filters=None):
    enabled = {line.strip() for line in protocols.splitlines()}
    require(enabled <= {
        'Supported file protocols:', 'Input:', 'Output:', 'file', 'pipe', 'http', 'https', 'tcp', 'tls', ''
    }, 'Unexpected FFmpeg protocol')
    require({'file', 'pipe', 'http', 'https', 'tcp', 'tls'} <= enabled, 'Missing required media protocol')
    require(not any(line.split()[-1:] == ['rtsp'] or 'RTSP input' in line for line in demuxers.splitlines()),
            'RTSP demuxer must remain disabled')
    flags = shlex.split(configuration)
    require('--disable-demuxer=rtsp,sdp,rtp' in flags and '--disable-muxer=rtsp,rtp,rtp_mpegts' in flags,
            'Missing bounded media build configuration')
    require('--disable-filter=' + ','.join(DISABLED_FILTERS) in flags, 'Missing disabled-filter build configuration')
    present = filter_names(filters or '')
    require(set(REQUIRED_FILTERS) <= present, 'Missing required media filter')
    require(not present & set(DISABLED_FILTERS), 'Filters with unfixed vulnerabilities must remain disabled')
    require('Source: https://ffmpeg.org/releases/ffmpeg-' + VERSION + '.tar.xz' in source
            and 'SHA256: ' + SOURCE_SHA256 in source, 'Unreviewed FFmpeg source')
    for binary in ['ffmpeg', 'ffprobe']:
        require(versions[binary].startswith(binary + ' version ' + VERSION + ' '), 'Unexpected ' + binary + ' version')


def http_range_roundtrip():
    buffer = io.BytesIO()
    marker = struct.pack('<h', 1234)
    with wave.open(buffer, 'wb') as output:
        output.setnchannels(1); output.setsampwidth(2); output.setframerate(44100)
        output.writeframes(b'\0\0' * 44100 + marker * (2 * 44100))
    data = buffer.getvalue()
    requests = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def do_GET(self):
            if self.path != '/audio.wav':
                self.send_error(404); return
            header = self.headers.get('Range')
            match = re.fullmatch(r'bytes=(\d+)-(\d*)', header) if header else None
            if header and not match:
                self.send_error(416); return
            start = int(match[1]) if match else 0
            end = min(int(match[2]), len(data) - 1) if match and match[2] else len(data) - 1
            if start > end:
                self.send_error(416); return
            requests.append({'start': start, 'end': end, 'range': bool(match)})
            self.send_response(206 if match else 200)
            self.send_header('Content-Type', 'audio/wav')
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Length', str(end - start + 1))
            if match:
                self.send_header('Content-Range', f'bytes {start}-{end}/{len(data)}')
            self.end_headers()
            try:
                self.wfile.write(data[start:end + 1])
            except (BrokenPipeError, ConnectionResetError):
                pass  # A normal media seek may abandon its previous connection.

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        url = f'http://127.0.0.1:{server.server_port}/audio.wav'
        metadata = json.loads(run('ffprobe', '-show_entries', 'format=duration', '-of', 'json', url))
        require(abs(float(metadata['format']['duration']) - 3) < 0.001, 'Remote media probe failed')
        clipped = run('ffmpeg', '-ss', '1.5', '-i', url, '-t', '0.05', '-acodec', 'pcm_s16le', '-f', 'wav', 'pipe:1')
        with wave.open(io.BytesIO(clipped), 'rb') as decoded:
            samples = decoded.readframes(44100)
        require(samples == marker * 2205, 'HTTP media seek/clip samples differ')
        require(any(request['range'] for request in requests), 'HTTP byte-range input was not exercised')
        return requests
    finally:
        server.shutdown(); server.server_close(); thread.join(timeout=5)
        require(not thread.is_alive(), 'Media fixture server did not stop')


def verify():
    versions = {name: subprocess.check_output([name, '-version'], text=True, timeout=30).splitlines()[0]
                for name in ['ffmpeg', 'ffprobe']}
    protocols = subprocess.check_output(['ffmpeg', '-hide_banner', '-protocols'], text=True, timeout=30)
    demuxers = subprocess.check_output(['ffmpeg', '-hide_banner', '-demuxers'], text=True, timeout=30)
    configuration = subprocess.check_output(['ffmpeg', '-hide_banner', '-buildconf'], text=True, timeout=30)
    filters = subprocess.check_output(['ffmpeg', '-hide_banner', '-filters'], text=True, timeout=30)
    source = Path('/usr/share/doc/videoq-ffmpeg/source').read_text()
    check_inventory(protocols, demuxers, configuration, source, versions, filters)
    binaries = {}
    for name in ['ffmpeg', 'ffprobe']:
        path = Path(shutil.which(name)).resolve()
        require(path == Path('/usr/local/bin') / name, 'Unexpected native media binary path')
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
    require(frame.startswith(b'\x89PNG\r\n\x1a\n'), 'MP4 video frame extraction failed')
    requests = http_range_roundtrip()
    return {'version': VERSION, 'sourceSha256': SOURCE_SHA256, 'versions': versions, 'binarySha256': binaries,
            'mediaChecks': ['WAV', 'MP3 encode/decode', 'PNG', 'MP4 audio/frame extraction', 'HTTP probe', 'HTTP range/seek/clip'], 'httpRequests': requests}


if __name__ == '__main__':
    print(json.dumps(verify(), indent=2))
