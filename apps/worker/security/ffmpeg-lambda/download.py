"""Download the unchanged retained upstream archive without credentials."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile
from urllib.request import Request, urlopen

MAX_ARCHIVE_BYTES = 256 * 1024 * 1024
RELEASE = 'https://github.com/videoq-jp/videoq/releases/download/dependency-ffmpeg-9.1-btbn-20261128/'


def download(architecture, output):
    pins = json.loads(Path(__file__).with_name('pins.json').read_text())
    pin = pins['architectures'][architecture]
    name = f"ffmpeg-{pins['buildVersion']}-{pin['platform']}-lgpl-9.1.tar.xz"
    output = Path(output)
    if output.exists():
        raise ValueError('Download output must not exist')
    request = Request(RELEASE + name, headers={'User-Agent': 'VideoQ-dependency-build'})
    with tempfile.TemporaryDirectory(dir=output.parent, prefix='ffmpeg-download-') as directory:
        path = Path(directory) / name
        checksum = hashlib.sha256()
        size = 0
        with urlopen(request, timeout=120) as response, path.open('wb') as stream:
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_ARCHIVE_BYTES:
                    raise ValueError('Upstream archive exceeds size limit')
                checksum.update(chunk)
                stream.write(chunk)
        if checksum.hexdigest() != pin['archiveSha256']:
            raise ValueError('Retained upstream archive checksum mismatch')
        path.replace(output)
    return {'url': RELEASE + name, 'sha256': checksum.hexdigest(), 'bytes': size}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--architecture', required=True, choices=['arm64', 'amd64'])
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    print(json.dumps(download(args.architecture, args.output), indent=2))
