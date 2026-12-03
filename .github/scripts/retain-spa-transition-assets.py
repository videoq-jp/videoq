"""Retain source-controlled immutable assets without an expiring Actions input."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import sys
import zipfile

ARCHIVE_SHA = '2c318b5c69f7689475718ffb9ee7e7d6902aae6e1d9f75940d6e28504854c761'
MANIFEST_SHA = 'c9427e12cf333e4b35767b1aa502cbb659428914ce7c2582459b5c769239bdbe'
MANIFEST = Path(__file__).with_name('spa-retained-assets.json')


def retain(archive, destination):
    archive, destination = Path(archive), Path(destination)
    if archive.stat().st_size > 8 * 1024 * 1024:
        raise ValueError('archive limit')
    digest = hashlib.sha256()
    with archive.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    if digest.hexdigest() != ARCHIVE_SHA:
        raise ValueError('archive digest')
    with zipfile.ZipFile(archive) as z:
        names = z.namelist()
        if len(names) != len(set(names)) or len(names) > 2500:
            raise ValueError('archive entries')
        for entry in z.infolist():
            path = PurePosixPath(entry.filename)
            if path.is_absolute() or '..' in path.parts or '\\' in entry.filename or stat.S_ISLNK(entry.external_attr >> 16):
                raise ValueError('unsafe entry')
        if MANIFEST.stat().st_size > 2 * 1024 * 1024:
            raise ValueError('manifest limit')
        raw = MANIFEST.read_bytes()
        if hashlib.sha256(raw).hexdigest() != MANIFEST_SHA:
            raise ValueError('manifest digest')
        manifest = json.loads(raw)
        if manifest['source'] != 'dc0e604b27074b9950ec86fc8f58caf0904b7d8b' or manifest['kind'] != 'immutable-spa-asset-seed' or manifest['schema'] != 1:
            raise ValueError('previous source')
        pending = []
        total = 0
        for item in manifest['files']:
            path = PurePosixPath(item['path'])
            if path.is_absolute() or '..' in path.parts or not str(path).startswith('assets/') or '\\' in str(path):
                raise ValueError('manifest path')
            data = z.read(str(path))
            total += len(data)
            if total > 16 * 1024 * 1024 or len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
                raise ValueError('payload integrity')
            target = destination.joinpath(*path.parts)
            parents = [destination, *list(target.parents)[:len(path.parts) - 1]]
            if target.is_symlink() or any(parent.is_symlink() for parent in parents):
                raise ValueError('destination symlink')
            if target.exists() and target.read_bytes() != data:
                raise ValueError('asset collision')
            pending.append((target, data))
        if len(manifest['files']) != 426 or len(pending) != 426 or set(names) != {f['path'] for f in manifest['files']}:
            raise ValueError('payload count')
        for target, data in pending:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    return {'retainedAssets': len(pending), 'previousSource': manifest['source']}


if __name__ == '__main__':
    print(json.dumps(retain(*sys.argv[1:])))
