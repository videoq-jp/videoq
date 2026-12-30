"""Place hash-locked wheels and the reviewed local-audio guard on a runtime volume.

Wheel archives are cached next to model weights for offline restarts. Only the
runtime volume is extracted; the upstream vLLM image remains unchanged.
"""
import argparse
import hashlib
from email.parser import BytesParser
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
import urllib.parse
import urllib.request
import zipfile


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


PATCHED_AV_FILENAME = 'av-19.0.2-cp312-abi3-manylinux_2_28_x86_64.whl'
PATCHED_AV_URL = ('https://github.com/videoq-jp/videoq/releases/download/'
                  'videoq-audio-wheel-20261126-v1/' + PATCHED_AV_FILENAME)


def validate_manifest(manifest):
    if manifest.get('schemaVersion') != 1 or manifest.get('platform') != 'linux/amd64' or manifest.get('python') != '3.14':
        raise ValueError('Unsupported wheel manifest')
    if not re.fullmatch(r'vllm/vllm-openai@sha256:[a-f0-9]{64}', manifest.get('image', '')):
        raise ValueError('An exact upstream vLLM image is required')
    if {p['name'] for p in manifest['packages']} != {'av', 'scipy', 'soundfile', 'soxr', 'dnspython', 'urllib3'} or len(manifest['packages']) != 6:
        raise ValueError('Only the reviewed Whisper audio additions are permitted')
    for package in manifest['packages']:
        url = urllib.parse.urlsplit(package['url'])
        if package['name'] == 'av':
            if (package['url'], package['version'], package['filename'], package.get('ffmpegVersion')) != (
                    PATCHED_AV_URL, '19.0.2', PATCHED_AV_FILENAME, '9.1'):
                raise ValueError('PyAV must use the exact reviewed FFmpeg 9.1 release asset')
        elif url.scheme != 'https' or url.netloc != 'files.pythonhosted.org' or url.query or url.fragment:
            raise ValueError('Companion wheels must come from PyPI')
        if Path(url.path).name != package['filename'] or Path(package['filename']).name != package['filename'] or not package['filename'].endswith('.whl'):
            raise ValueError('Unexpected wheel filename')
        if not re.fullmatch(r'[a-f0-9]{64}', package['sha256']) or not 0 < package['size'] <= 100 * 1024**2:
            raise ValueError('Invalid wheel identity')


def cached_wheel(package, cache, download):
    path = cache / package['filename']
    if path.is_file() and path.stat().st_size == package['size'] and sha256(path) == package['sha256']:
        return path
    # Reuse byte-identical wheels when only the trusted runtime guard changes.
    for candidate in cache.parent.glob('*/' + package['filename']):
        if candidate.is_file() and candidate.stat().st_size == package['size'] and sha256(candidate) == package['sha256']:
            return candidate
    if not download:
        raise ValueError(f"Missing or corrupt cached wheel: {package['filename']}")
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=cache, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            with urllib.request.urlopen(package['url'], timeout=120) as response:
                count = 0
                while chunk := response.read(1024**2):
                    count += len(chunk)
                    if count > package['size']:
                        raise ValueError('Wheel exceeds its locked size')
                    stream.write(chunk)
            stream.flush()
            if count != package['size'] or sha256(temporary) != package['sha256']:
                raise ValueError('Wheel checksum or size mismatch')
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    return path


def extract_wheel(path, package, destination):
    with zipfile.ZipFile(path) as wheel:
        entries = wheel.infolist()
        if sum(e.file_size for e in entries) > 512 * 1024**2:
            raise ValueError('Expanded wheel exceeds limit')
        metadata = [e for e in entries if e.filename.endswith('.dist-info/METADATA')]
        if len(metadata) != 1:
            raise ValueError('Wheel must contain one distribution')
        info = BytesParser().parsebytes(wheel.read(metadata[0]))
        if info['Name'].lower().replace('-', '_') != package['name'].replace('-', '_') or info['Version'] != package['version']:
            raise ValueError('Wheel metadata does not match the lock')
        for entry in entries:
            name = PurePosixPath(entry.filename)
            if name.is_absolute() or '..' in name.parts or '\\' in entry.filename or stat.S_ISLNK(entry.external_attr >> 16):
                raise ValueError('Unsafe wheel path')
            if not name.parts or entry.is_dir():
                continue
            if name.suffix == '.pth' or name.parts[0] in {'sitecustomize.py', 'sitecustomize.pyc', 'usercustomize.py', 'usercustomize.pyc'}:
                raise ValueError('Wheel startup hooks are not permitted')
            if name.parts[0].endswith('.data'):
                if len(name.parts) < 3 or name.parts[1] not in {'purelib', 'platlib'}:
                    raise ValueError('Wheel scripts and system data are not permitted')
                name = PurePosixPath(*name.parts[2:])
            target = destination.joinpath(*name.parts)
            if target.exists():
                raise ValueError(f'Duplicate wheel path: {name}')
            target.parent.mkdir(parents=True, exist_ok=True)
            with wheel.open(entry) as source, target.open('xb') as output:
                shutil.copyfileobj(source, output)


def provision(manifest_path, cache_root, destination, download=False):
    raw = manifest_path.read_bytes()
    manifest = json.loads(raw)
    validate_manifest(manifest)
    guard = Path(__file__).with_name('audio_guard.py').read_bytes()
    if hashlib.sha256(guard).hexdigest() != manifest.get('runtimeGuardSha256'):
        raise ValueError('Audio guard does not match the reviewed manifest')
    # Pure-Python stand-in that keeps vLLM from importing the vulnerable native
    # orjson 3.13.0 (no fixed release exists); see orjson_overlay.py.
    orjson_overlay = Path(__file__).with_name('orjson_overlay.py').read_bytes()
    if hashlib.sha256(orjson_overlay).hexdigest() != manifest.get('orjsonOverlaySha256'):
        raise ValueError('orjson overlay does not match the reviewed manifest')
    lock = hashlib.sha256(raw).hexdigest()
    cache = cache_root / '.videoq-vllm-audio' / lock
    paths = [(p, cached_wheel(p, cache, download)) for p in manifest['packages']]
    destination.mkdir(parents=True, exist_ok=True)
    # The init container writes to a fresh emptyDir; never overlay existing code.
    if any(destination.iterdir()):
        raise ValueError('Audio runtime destination must be empty')
    for package, path in paths:
        extract_wheel(path, package, destination)
    if (destination / 'sitecustomize.py').exists():
        raise ValueError('Wheel must not override the trusted audio guard')
    if (destination / 'orjson').exists():
        raise ValueError('Wheel must not override the trusted orjson overlay')
    (destination / 'sitecustomize.py').write_bytes(guard)
    (destination / 'orjson').mkdir()
    (destination / 'orjson' / '__init__.py').write_bytes(orjson_overlay)
    (destination / '.videoq-audio.json').write_text(json.dumps({'lockSha256': lock, 'manifest': manifest}))
    return lock


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', type=Path, required=True)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--destination', type=Path, required=True)
    parser.add_argument('--download', action='store_true')
    args = parser.parse_args()
    print(provision(args.manifest, args.cache, args.destination, args.download))
