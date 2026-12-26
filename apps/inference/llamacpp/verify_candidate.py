"""Verify a loaded llama.cpp candidate's provenance; never build, publish, prune, or restart Docker."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import platform
from pathlib import Path, PurePosixPath
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parent
PROVENANCE = json.loads((ROOT / 'provenance.json').read_text())
FORBIDDEN_PACKAGES = {'wolfi-base', 'busybox', 'apk-tools', 'bash', 'linux-headers', 'linux-libc-dev', 'gcc', 'g++', 'build-base',
                      'binutils', 'make', 'cmake', 'git', 'wget', 'curl', 'python3', 'pebble'}
FORBIDDEN_FILES = {'bin/sh', 'bin/ash', 'bin/bash', 'bin/busybox', 'usr/bin/busybox', 'sbin/apk', 'usr/bin/apk', 'usr/bin/gcc',
                   'usr/bin/g++', 'usr/bin/cc', 'usr/bin/cmake', 'usr/bin/git', 'usr/bin/make', 'usr/bin/wget', 'usr/bin/curl',
                   'usr/bin/pebble', 'usr/bin/python3'}


def docker(*args: str, timeout: int = 180) -> str:
    return subprocess.run(['docker', *args], check=True, text=True, capture_output=True, timeout=timeout).stdout.strip()


def inspect(image: str) -> dict:
    rows = json.loads(docker('image', 'inspect', image))
    if len(rows) != 1:
        raise ValueError('Ambiguous image')
    return rows[0]


def tree(directory: Path) -> dict[str, str]:
    """Map every entry to its file hash or symlink target, refusing escapes."""
    result = {}
    root = directory.resolve()
    for path in sorted(directory.rglob('*')):
        name = path.relative_to(directory).as_posix()
        if path.is_symlink():
            target = os.readlink(path)
            if PurePosixPath(target).is_absolute() or not (path.parent / target).resolve().is_relative_to(root):
                raise ValueError(f'Symlink escapes /app: {name}')
            result[name] = 'symlink:' + target
        elif path.is_file():
            result[name] = hashlib.sha256(path.read_bytes()).hexdigest()
        elif not path.is_dir():
            raise ValueError(f'Unexpected special file: {name}')
    if 'llama-server' not in result or not any('.so' in name for name in result):
        raise ValueError('Server/shared libraries missing')
    return result


def validate_inventory(names: list[str], packages: list[str]) -> None:
    for raw in names:
        name = str(PurePosixPath(raw.removeprefix('./')))
        if name.startswith('/') or '..' in PurePosixPath(name).parts:
            raise ValueError('Unsafe archive member')
        if name in FORBIDDEN_FILES or name.startswith(('usr/include/', 'usr/local/include/')):
            raise ValueError(f'Unexpected development/tool file: {name}')
        if name.endswith(('.h', '.hpp', '.a', '.o', '.cpp', '.c', '.gguf')):
            raise ValueError(f'Unexpected development/model file: {name}')
    if not packages:
        raise ValueError('Runtime package inventory missing')
    for name in packages:
        if name in FORBIDDEN_PACKAGES or name.endswith(('-dev', '-devel', '-headers')):
            raise ValueError(f'Unexpected development/tool package: {name}')


def verify(candidate: str, architecture: str, receipt: Path) -> dict:
    native = {'x86_64': 'amd64', 'amd64': 'amd64', 'aarch64': 'arm64', 'arm64': 'arm64'}
    if native.get(platform.machine().lower()) != architecture or native.get(docker('info', '--format', '{{.Architecture}}').lower()) != architecture:
        raise ValueError('Native host and Docker architecture must match the requested platform')
    upstream = PROVENANCE['binarySourceImages'][architecture]
    docker('pull', '--platform', f'linux/{architecture}', upstream, timeout=300)
    source_info, info = inspect(upstream), inspect(candidate)
    if source_info['Architecture'] != architecture or info['Architecture'] != architecture:
        raise ValueError('Native architecture mismatch')
    if source_info['Config'].get('Labels', {}).get('org.opencontainers.image.revision') != PROVENANCE['upstreamRevision']:
        raise ValueError('Upstream image revision differs from provenance')
    labels = info['Config'].get('Labels') or {}
    if labels.get('io.videoq.llamacpp.upstream.image') != upstream or labels.get('io.videoq.llamacpp.upstream.revision') != PROVENANCE['upstreamRevision']:
        raise ValueError('Candidate upstream provenance label mismatch')
    config = info['Config']
    if config.get('User') != '10001:10001' or config.get('Entrypoint') != [PROVENANCE['runtimeExecutable']] or config.get('Cmd'):
        raise ValueError('Candidate must run the reviewed entrypoint as non-root without a default command')
    containers = []
    try:
        with tempfile.TemporaryDirectory(prefix='videoq-llamacpp-candidate-') as temp:
            directory = Path(temp)
            for name, image in [('source', upstream), ('candidate', candidate)]:
                container = docker('create', '--entrypoint', '/app/llama-server', image, '--help')
                containers.append(container)
                docker('cp', f'{container}:/app', str(directory / name))
            source, copied = tree(directory / 'source'), tree(directory / 'candidate')
            if source != copied:
                raise ValueError('Candidate /app differs from the approved upstream bytes')
            archive = directory / 'runtime.tar'
            docker('export', '--output', str(archive), containers[1])
            with tarfile.open(archive) as rootfs:
                names = rootfs.getnames()
                database = next((n for n in ['usr/lib/apk/db/installed', 'lib/apk/db/installed'] if n in names), None)
                if database is None:
                    raise ValueError('Runtime package inventory missing')
                packages = sorted(line[2:] for line in rootfs.extractfile(database).read().decode().splitlines() if line.startswith('P:'))
                validate_inventory(names, packages)
                linked = rootfs.extractfile('usr/share/doc/videoq-llamacpp/linked-libraries.txt').read().decode()
                if 'not found' in linked or 'libllama' not in linked or 'libssl.so.3' not in linked:
                    raise ValueError('Missing or incomplete dynamic loader dependency receipt')
            result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--read-only', '--cap-drop', 'ALL',
                                     '--security-opt', 'no-new-privileges', candidate, '--help'],
                                    capture_output=True, text=True, timeout=60, check=True)
            if '--model' not in result.stdout + result.stderr:
                raise ValueError('Unexpected server help response')
            evidence = {'architecture': architecture, 'candidateConfigDigest': info['Id'], 'upstreamImage': upstream,
                        'upstreamRevision': PROVENANCE['upstreamRevision'], 'exactUpstreamAppHashes': copied,
                        'runtimePackages': packages, 'linkedLibraries': linked, 'noShellOrPackageManager': True,
                        'fullSecurityScanRequiredSeparately': True, 'published': False}
            receipt.write_text(json.dumps(evidence, indent=2) + '\n')
            return evidence
    finally:
        for container in reversed(containers):
            subprocess.run(['docker', 'rm', '--force', container], capture_output=True, timeout=30)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', required=True)
    parser.add_argument('--architecture', choices=['amd64', 'arm64'], required=True)
    parser.add_argument('--receipt', type=Path, required=True)
    args = parser.parse_args()
    summary = verify(args.candidate, args.architecture, args.receipt)
    print(json.dumps({k: v for k, v in summary.items() if k not in ('exactUpstreamAppHashes', 'linkedLibraries')}))
