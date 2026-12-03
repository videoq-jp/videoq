"""Retain immutable URLs from the last deployed release, never its executable Worker."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import sys
import zipfile

ARCHIVE_SHA = '619f6b4f24891005276a2dcebedd4a2f9b09f651bd72dcfe396cebdbed75d108'
MANIFEST_SHA = 'a36505c6552fa8bf253a6625ee5a6020694da8e6e32ec0c4debe3b5f4cb63b63'


def retain(archive, destination):
    archive, destination = Path(archive), Path(destination)
    if archive.stat().st_size > 128 * 1024 * 1024:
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
        prefix = 'web-release/'
        raw = z.read(prefix + 'release-manifest.json')
        if hashlib.sha256(raw).hexdigest() != MANIFEST_SHA:
            raise ValueError('manifest digest')
        manifest = json.loads(raw)
        if manifest['lineage']['source'] != 'dc0e604b27074b9950ec86fc8f58caf0904b7d8b' or manifest['profile'] != 'rsc':
            raise ValueError('previous source')
        pending = []
        total = 0
        for item in manifest['files']:
            path = PurePosixPath(item['path'])
            if path.is_absolute() or '..' in path.parts:
                raise ValueError('manifest path')
            data = z.read(prefix + str(path))
            total += len(data)
            if total > 96 * 1024 * 1024 or len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
                raise ValueError('payload integrity')
            if str(path).startswith('web/assets/assets/'):
                target = destination.joinpath(*path.parts[2:])
                parents = [destination, *list(target.parents)[:len(path.parts) - 3]]
                if target.is_symlink() or any(parent.is_symlink() for parent in parents):
                    raise ValueError('destination symlink')
                if target.exists() and target.read_bytes() != data:
                    raise ValueError('asset collision')
                pending.append((target, data))
        if len(manifest['files']) != 486 or len(pending) != 426:
            raise ValueError('payload count')
        for target, data in pending:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    return {'retainedAssets': len(pending), 'previousSource': manifest['lineage']['source']}


if __name__ == '__main__':
    print(json.dumps(retain(*sys.argv[1:])))
