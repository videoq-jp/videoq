#!/usr/bin/env python3
"""Install reviewed Anchore release binaries after verifying committed SHA-256 pins."""
import hashlib
import io
import json
import os
import pathlib
import platform
import tarfile
import urllib.request
import urllib.error

PINS = {
    'grype': ('0.122.0', {
        'linux_amd64': 'e697e6f7224637df87e267e4318cc027feae99a8e1b80280241d32b9ee5d4920',
        'linux_arm64': '7ebb44a7e69f8ca2491040e140a802117b2bf3ca8360d3856b3e0b9fe79962c4',
        'darwin_arm64': 'ca8907493c82181b0ceb6fe782ebdcb98b30dcd477319aaad7be89aa7590461b',
    }),
    'syft': ('1.57.2', {
        'linux_amd64': 'ad92bd3ec1b94a3df01d4d0aec199afa9c42b72e86da436ff5f837914d32706b',
        'linux_arm64': '8efe605309c98798e1ee0cffdcf8c05ca26819b4cd44c0b03650f1e963e9bdb6',
        'darwin_arm64': '38afbcc03a9d9afac2d7572432fd2c435e051e03930582ea90f4710ffb515224',
    }),
}

# Same reviewed releases, through GitHub's immutable asset-ID endpoint.
ASSET_IDS = {
    'grype': {'linux_amd64': 756374293, 'linux_arm64': 756374295, 'darwin_arm64': 756374404},
    'syft': {'linux_amd64': 756262255, 'linux_arm64': 756262248, 'darwin_arm64': 756262237},
}


def download(name, target):
    version, checksums = PINS[name]
    archive = f'{name}_{version}_{target}.tar.gz'
    url = f'https://github.com/anchore/{name}/releases/download/v{version}/{archive}'
    try:
        payload = urllib.request.urlopen(url, timeout=120).read()
    except urllib.error.HTTPError as error:
        if error.code != 404:
            raise
        api = f'https://api.github.com/repos/anchore/{name}/releases/assets/{ASSET_IDS[name][target]}'
        metadata = json.loads(urllib.request.urlopen(api, timeout=60).read())
        if (metadata.get('id') != ASSET_IDS[name][target] or metadata.get('name') != archive or
                metadata.get('browser_download_url') != url or metadata.get('state') != 'uploaded' or
                metadata.get('digest') != 'sha256:' + checksums[target]):
            raise ValueError(f'{name} release asset authority mismatch')
        request = urllib.request.Request(api, headers={'Accept': 'application/octet-stream'})
        payload = urllib.request.urlopen(request, timeout=120).read()
    if hashlib.sha256(payload).hexdigest() != checksums[target]:
        raise ValueError(f'{name} checksum mismatch')
    return payload


def install(destination):
    target = platform.system().lower() + '_' + {'x86_64': 'amd64', 'aarch64': 'arm64', 'arm64': 'arm64'}[platform.machine()]
    destination.mkdir(parents=True, exist_ok=True)
    for name, (version, checksums) in PINS.items():
        payload = download(name, target)
        with tarfile.open(fileobj=io.BytesIO(payload), mode='r:gz') as bundle:
            binary = bundle.extractfile(name).read()
        (destination / name).write_bytes(binary)
        (destination / name).chmod(0o755)


if __name__ == '__main__':
    install(pathlib.Path(os.environ['SECURITY_TOOLS_DIR']))
