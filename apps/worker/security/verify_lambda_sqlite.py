"""Bind Lambda's bundled SQLite names to the verified Amazon Linux library.

DNF does not own the duplicate files under /var/lang/lib. Keep the existing
SONAME paths, but use the patched RPM payload instead of retaining stale bytes.
"""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import re
import subprocess
import sys

NAMES = ('libsqlite3.so', 'libsqlite3.so.0', 'libsqlite3.so.0.8.6')
RUNTIME = Path('/var/lang/lib')
SYSTEM = Path('/usr/lib64/libsqlite3.so.0')


def require_fixed_version(version):
    match = re.fullmatch(r'3\.40\.0-1\.amzn2023\.0\.(\d+)', version)
    if not match or int(match[1]) < 10:
        raise ValueError('Require Amazon Linux SQLite ALAS2023-2026-3573 fix or newer: ' + version)


def verified_package():
    version = subprocess.check_output(
        ['rpm', '-q', '--qf', '%{VERSION}-%{RELEASE}', 'sqlite-libs'], text=True).strip()
    require_fixed_version(version)
    subprocess.run(['rpm', '-V', 'sqlite-libs'], check=True, capture_output=True, text=True)
    payload = SYSTEM.resolve(strict=True)
    if payload.parent != Path('/usr/lib64') or not payload.is_file():
        raise ValueError('Unexpected SQLite RPM payload path')
    owner = subprocess.check_output(['rpm', '-qf', '--qf', '%{NAME}', str(payload)], text=True).strip()
    if owner != 'sqlite-libs':
        raise ValueError('SQLite payload is not owned by the verified RPM')
    return {'package': 'sqlite-libs', 'version': version, 'path': str(payload),
            'sha256': hashlib.sha256(payload.read_bytes()).hexdigest()}


def validate_bundle(runtime, payload):
    if runtime.is_symlink() or not runtime.is_dir():
        raise ValueError('Unexpected Lambda library directory')
    runtime = runtime.resolve(strict=True)
    payload = payload.resolve(strict=True)
    paths = {path.name: path for path in runtime.glob('libsqlite3.so*')}
    if set(paths) != set(NAMES):
        raise ValueError('Unexpected Lambda SQLite file set')
    for path in paths.values():
        target = path.resolve(strict=True)
        if not target.is_file() or (target.parent != runtime and target != payload):
            raise ValueError('Lambda SQLite path escapes the reviewed bundle')
    return paths


def verify():
    package = verified_package()
    payload = Path(package['path'])
    paths = validate_bundle(RUNTIME, payload)
    if any(not path.is_symlink() or path.resolve(strict=True) != payload for path in paths.values()):
        raise ValueError('Lambda SQLite names do not select the verified RPM')
    # This process starts after installation, so an old dlopen mapping cannot
    # masquerade as the replacement. Check actual loaded bytes, not just links.
    import sqlite3
    with sqlite3.connect(':memory:') as db:
        db.execute('create table samples (id integer primary key, value text)')
        db.execute('insert into samples(value) values (?)', ('日本語\nSQLite',))
        db.commit()
        db.execute('update samples set value = ?', ('rollback',))
        db.rollback()
        if db.execute('select value from samples').fetchone() != ('日本語\nSQLite',):
            raise ValueError('SQLite transaction roundtrip failed')
        if db.execute('pragma integrity_check').fetchone() != ('ok',):
            raise ValueError('SQLite integrity check failed')
        with sqlite3.connect(':memory:') as backup:
            db.backup(backup)
            if backup.execute('select value from samples').fetchone() != ('日本語\nSQLite',):
                raise ValueError('SQLite backup failed')
    mapped = {Path(line.split()[-1]).resolve(strict=True)
              for line in Path('/proc/self/maps').read_text().splitlines() if 'libsqlite3.so' in line}
    if mapped != {payload}:
        raise ValueError('Python loaded an unreviewed SQLite library: ' + str(mapped))
    return {'schemaVersion': 1, 'package': package, 'architecture': platform.machine(),
            'loadedPaths': sorted(map(str, mapped)), 'sqliteVersion': sqlite3.sqlite_version,
            'checks': ['parameterized Unicode roundtrip', 'rollback', 'integrity', 'backup'],
            'status': 'passed'}


def install():
    package = verified_package()
    payload = Path(package['path'])
    paths = validate_bundle(RUNTIME, payload)
    for path in paths.values():
        path.unlink()
        path.symlink_to(payload)
    proof = subprocess.check_output([sys.executable, str(Path(__file__).resolve()), '--verify'], text=True)
    receipt = json.loads(proof)
    if receipt['package'] != package or receipt['status'] != 'passed':
        raise ValueError('Replacement proof differs from the verified RPM')
    Path(__file__).with_name('receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    return receipt


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--install', action='store_true')
    mode.add_argument('--verify', action='store_true')
    args = parser.parse_args()
    print(json.dumps(install() if args.install else verify(), indent=2))
