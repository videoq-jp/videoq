"""Build/install the exact upstream CPython hashlib fix against the image ABI."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import sysconfig

COMMIT = '7d9da9208fc3dc126bebca6844dfe312afc43c34'
SOURCE_SHA256 = 'd907bf6b22ddd8a55e271d19f8e1e5eda07f931d3e5143698171904f0970e549'
FILES = {'_hashopenssl.c', 'hashlib.h', 'clinic/_hashopenssl.c.h', 'LICENSE'}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def identity(root):
    value = json.loads((root / 'manifest.json').read_text())
    require(value.get('schemaVersion') == 1 and value.get('pythonVersion') == '3.14.10'
            and value.get('sourceCommit') == COMMIT and value.get('vulnerability') == 'CVE-2026-119170',
            'Unexpected CPython backport identity')
    require(set(value.get('files', {})) == FILES and value['files']['_hashopenssl.c'] == SOURCE_SHA256,
            'Unexpected CPython source set')
    return value


def runtime():
    require(sys.implementation.name == 'cpython' and sys.version_info[:3] == (3, 14, 10),
            'Retire this backport when upgrading the Python release')
    require(not sysconfig.get_config_var('Py_GIL_DISABLED'), 'Unreviewed free-threaded ABI')
    require(platform.machine() in ('aarch64', 'arm64', 'x86_64', 'amd64'), 'Unreviewed architecture')
    origin = Path(importlib.util.find_spec('_hashlib').origin).resolve()
    expected = Path(sysconfig.get_config_var('DESTSHARED')) / ('_hashlib' + sysconfig.get_config_var('EXT_SUFFIX'))
    require(origin == expected.resolve(), 'Unexpected loaded hashlib path')
    return origin


def build(root, output):
    manifest = identity(root)
    for name, checksum in manifest['files'].items():
        require(digest(root / name) == checksum, 'Upstream source checksum mismatch: ' + name)
    original = runtime()
    output.mkdir(parents=True, exist_ok=True)
    binary = output / '_hashlib.so'
    include = Path(sysconfig.get_path('include'))
    subprocess.run(['gcc', '-shared', '-fPIC', '-O3', '-DNDEBUG', '-fno-strict-overflow',
                    '-I' + str(include), '-I' + str(include / 'internal'),
                    str(root / '_hashopenssl.c'), '-o', str(binary), '-lcrypto'],
                   check=True, timeout=180)
    receipt = {'schemaVersion': 1, 'python': list(sys.version_info[:3]),
               'machine': platform.machine(), 'source': manifest,
               'originalModuleSha256': digest(original), 'moduleSha256': digest(binary)}
    (output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    shutil.copyfile(root / 'manifest.json', output / 'manifest.json')
    shutil.copyfile(root / 'LICENSE', output / 'LICENSE')


def install(output):
    manifest = identity(output)
    receipt = json.loads((output / 'receipt.json').read_text())
    origin = runtime()
    require(receipt.get('schemaVersion') == 1 and receipt.get('source') == manifest
            and receipt.get('python') == list(sys.version_info[:3])
            and receipt.get('machine') == platform.machine(), 'Backport build ABI/source mismatch')
    require(digest(origin) == receipt.get('originalModuleSha256'), 'Original Python module changed')
    binary = output / '_hashlib.so'
    require(digest(binary) == receipt.get('moduleSha256'), 'Backport binary checksum mismatch')
    require(digest(output / 'LICENSE') == manifest['files']['LICENSE'], 'Missing upstream license')
    # Never overwrite a mapped shared object's inode in the installing Python.
    replacement = origin.with_name(origin.name + '.videoq-new')
    shutil.copyfile(binary, replacement)
    os.replace(replacement, origin)
    binary.unlink()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--install', type=Path)
    args = parser.parse_args()
    require(bool(args.output) != bool(args.install), 'Choose build or install')
    if args.install:
        install(args.install)
    else:
        build(Path(__file__).resolve().parent, args.output)
