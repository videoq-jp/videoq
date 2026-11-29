"""Apply only reviewed payloads inside a disposable, network-disabled AMD64 build."""
import hashlib
import importlib.metadata
import io
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile

from fetch import payloads, verify
from filesystem import EXCLUDED, canonical_path, changes, snapshot

HERE = Path(__file__).resolve().parent
SITE = Path('/usr/local/lib/python3.12/dist-packages')
MASKS = {str(SITE / name) for name in (
    'PyNvVideoCodec', 'opencv_python_headless.libs', 'mooncake', 'torchcodec')}


def run(*args):
    return subprocess.check_output(args, text=True, env={**os.environ,
        'PYTHONDONTWRITEBYTECODE': '1', 'PIP_DISABLE_PIP_VERSION_CHECK': '1',
        'DEBIAN_FRONTEND': 'noninteractive'})


def installed():
    lines = run('dpkg-query', '-W', '-f=${binary:Package}\t${Version}\t${db:Status-Abbrev}\n')
    return dict(line.split('\t', 1) for line in lines.splitlines())


def native_paths(inputs):
    directories = inputs['existingMaskedDirectoriesToRemove']
    if len(directories) != 4 or set(directories) != MASKS:
        raise ValueError('Removal scope differs from the four canonical masks')
    for value in directories:
        path = Path(value)
        if path.is_symlink() or not path.is_dir() or path.resolve() != path:
            raise ValueError(f'Unsafe native directory: {value}')
    for pin in inputs['requiredOriginalNativeBinaries']:
        path = Path(pin['path'])
        owner = next((Path(value) for value in directories if path.is_relative_to(value)), None)
        if owner is None or not path.resolve().is_relative_to(owner):
            raise ValueError('Native binary escaped removal scope')
        with path.open('rb') as stream:
            actual = hashlib.file_digest(stream, 'sha256').hexdigest()
        if actual != pin['sha256']:
            raise ValueError(f'Original native checksum mismatch: {path}')
    return directories


def protected_inventory():
    # Measure actual bytes, not just distribution version strings. The scope is
    # explicitly reported: these are engine/toolkit trees, not every base file.
    roots = [SITE / name for name in ('vllm', 'torch', 'nvidia', 'triton')]
    roots += sorted(Path('/usr/local').glob('cuda*'))
    if not roots or any(not root.exists() for root in roots[:4]):
        raise ValueError('Expected engine trees are missing')
    entries = {}
    for root in roots:
        paths = [root] if root.is_symlink() else [root, *root.rglob('*')]
        for path in paths:
            key = str(path)
            if path.is_symlink():
                entries[key] = {'link': os.readlink(path)}
            elif path.is_file():
                with path.open('rb') as stream:
                    entries[key] = {'sha256': hashlib.file_digest(stream, 'sha256').hexdigest(),
                                    'mode': path.stat().st_mode & 0o7777}
    if not entries:
        raise ValueError('Empty protected engine inventory')
    canonical = json.dumps(entries, sort_keys=True, separators=(',', ':')).encode()
    return {'roots': [str(p) for p in roots], 'files': len(entries),
            'sha256': hashlib.sha256(canonical).hexdigest()}



def declared_changes(inputs, directory):
    exact = {'/var/lib/dpkg/status', '/var/lib/dpkg/status-old',
             '/var/lib/dpkg/lock', '/var/lib/dpkg/lock-frontend',
             '/var/lib/dpkg/triggers/Lock', '/var/lib/dpkg/triggers/Unincorp',
             '/etc/ld.so.cache', '/var/cache/ldconfig/aux-cache',
             '/var/log/dpkg.log', '/var/log/alternatives.log'}
    for pin in inputs['osPackages']:
        exact.update(canonical_path(path) for path in run('dpkg-query', '-L', pin['name']).splitlines())
        qualified = run('dpkg-query', '-W', '-f=${binary:Package}', pin['name']).strip()
        exact.update(str(path) for path in Path('/var/lib/dpkg/info').glob(qualified + '.*'))
        deb = str(directory / pin['url'].rsplit('/', 1)[1])
        for argument in ['--fsys-tarfile', '--ctrl-tarfile']:
            data = subprocess.check_output(['dpkg-deb', argument, deb], timeout=90)
            with tarfile.open(fileobj=io.BytesIO(data), mode='r:') as archive:
                for member in archive:
                    name = member.name.removeprefix('./').rstrip('/')
                    if name in ('', '.'):
                        continue
                    if argument == '--fsys-tarfile':
                        exact.add(canonical_path('/' + name))
                    else:
                        if '/' in name or name in ('.', '..'):
                            raise ValueError('Unexpected Debian control member path')
                        exact.add('/var/lib/dpkg/info/' + qualified + '.' + name)
        exact.update('/var/lib/dpkg/info/' + qualified + '.' + suffix for suffix in ('list', 'md5sums'))
    wheel = inputs['pythonPatch']
    current = importlib.metadata.distribution(wheel['name'])
    for relative in current.files or []:
        path = Path(current.locate_file(relative))
        if not path.is_relative_to(SITE) or '..' in path.parts:
            raise ValueError('dnspython distribution inventory escaped site-packages')
        exact.add(str(path))
    subtrees = set(inputs['existingMaskedDirectoriesToRemove'])
    subtrees.update([str(SITE / 'dns'), str(SITE / ('dnspython-' + wheel['beforeVersion'] + '.dist-info')),
                     str(SITE / ('dnspython-' + wheel['version'] + '.dist-info'))])
    return exact, subtrees


def apply(directory):
    if platform.machine() != 'x86_64' or sys.version_info[:2] != (3, 12):
        raise ValueError('Candidate build requires native AMD64 Python 3.12')
    inputs = json.loads((HERE / 'inputs.json').read_text())
    pins = payloads(inputs)
    directory = Path(directory)
    for name, pin in pins:
        verify(directory / name, pin)
    before = installed()
    for pin in inputs['osPackages']:
        name = pin['name']
        actual = run('dpkg-query', '-W', '-f=${Version}', name).strip()
        if actual != pin['beforeVersion']:
            raise ValueError(f'Unexpected base package version: {name}={actual}')
        file = directory / pin['url'].rsplit('/', 1)[1]
        fields = run('dpkg-deb', '-f', str(file), 'Package', 'Version', 'Architecture').splitlines()
        expected = [f"Package: {name}", f"Version: {pin['version']}",
                    f"Architecture: {pin['architecture']}"]
        if fields != expected:
            raise ValueError(f'Debian payload metadata mismatch: {name}')
    wheel = inputs['pythonPatch']
    if importlib.metadata.version(wheel['name']) != wheel['beforeVersion']:
        raise ValueError('Unexpected base dnspython version')
    masks = native_paths(inputs)  # Validate every original hash before any mutation.
    protected_before = protected_inventory()
    exact, subtrees = declared_changes(inputs, directory)
    filesystem_before = snapshot()
    debs = [str(directory / name) for name, _ in pins if name.endswith('.deb')]
    run('dpkg', '--install', *debs)  # No APT, dependency resolver, network or force flags.
    run(sys.executable, '-m', 'pip', 'install', '--no-index', '--no-deps', '--no-compile', '--no-cache-dir',
        str(directory / wheel['filename']))
    for value in masks:
        shutil.rmtree(value)
        Path(value).mkdir(mode=0o755)  # Keep canonical read-only mount points.
    after = installed()
    names = {p['name'] for p in inputs['osPackages']}
    for name in set(before) | set(after):
        if name.split(':')[0] not in names and before.get(name) != after.get(name):
            raise ValueError(f'Unapproved Debian package mutation: {name}')
    for pin in inputs['osPackages']:
        if run('dpkg-query', '-W', '-f=${Version}', pin['name']).strip() != pin['version']:
            raise ValueError('Target Debian version was not installed')
    audit = run('dpkg', '--audit')
    if audit.strip():
        raise ValueError(f'Incomplete package configuration: {audit}')
    if importlib.metadata.version(wheel['name']) != wheel['version']:
        raise ValueError('Target dnspython version was not installed')
    if any(list(Path(value).iterdir()) for value in masks):
        raise ValueError('Native directory removal incomplete')
    protected_after = protected_inventory()
    if protected_after != protected_before:
        raise ValueError('Protected engine/toolkit file contents changed')
    filesystem_after = snapshot()
    approved, rejected = changes(filesystem_before, filesystem_after, exact, subtrees)
    if rejected:
        raise ValueError('Undeclared filesystem mutations: ' + json.dumps({
            'count': len(rejected), 'first50': rejected[:50]}, sort_keys=True))
    inventory = {'schemaVersion': 1, 'before': filesystem_before, 'after': filesystem_after,
                 'excludedBuildMounts': sorted(EXCLUDED),
                 'postComparisonGeneratedFiles': ['/opt/videoq-package-runtime-files.json',
                                                  '/opt/videoq-package-runtime.json'],
                 'exactMutationPaths': sorted(exact), 'mutationSubtrees': sorted(subtrees),
                 'approvedChanges': approved, 'undeclaredChanges': []}
    inventory_bytes = (json.dumps(inventory, sort_keys=True, separators=(',', ':')) + '\n').encode()
    Path('/opt/videoq-package-runtime-files.json').write_bytes(inventory_bytes)
    return {'schemaVersion': 1, 'status': 'applied-not-qualified',
            'baseImage': inputs['baseImage'], 'osPackages': inputs['osPackages'],
            'pythonPatch': wheel, 'removedNativeDirectories': masks,
            'protectedEngineInventory': protected_after,
            'filesystemInventory': {'path': '/opt/videoq-package-runtime-files.json',
                'sha256': hashlib.sha256(inventory_bytes).hexdigest(),
                'beforeEntries': len(filesystem_before), 'afterEntries': len(filesystem_after),
                'declaredChanges': len(approved), 'undeclaredChanges': 0},
            'gpuCompatibilityVerified': False, 'runtimeQualified': False}


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('usage: apply.py PAYLOAD_DIRECTORY RECEIPT')
    receipt = apply(sys.argv[1])
    Path(sys.argv[2]).write_text(json.dumps(receipt, indent=2) + '\n')
