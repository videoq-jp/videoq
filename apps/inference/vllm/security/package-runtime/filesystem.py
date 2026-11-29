"""Measure build root contents and reject undeclared package-update changes."""
import hashlib
import os
from pathlib import Path, PurePosixPath
import stat

# BuildKit/runtime mounts and scratch state are outside the committed image.
# No broad /var, /etc, /root, /usr or /opt exclusion is permitted.
EXCLUDED = {'/proc', '/sys', '/dev', '/tmp', '/run', '/videoq-candidate',
            '/etc/hostname', '/etc/hosts', '/etc/resolv.conf'}


def snapshot(root=Path('/'), excluded=EXCLUDED):
    root = Path(root)
    result = {}
    pending = [root]
    while pending:
        path = pending.pop()
        relative = path.relative_to(root).as_posix()
        name = '/' if relative == '.' else '/' + relative
        if name != '/':
            name = name.rstrip('/')
        if name in excluded:
            continue
        info = path.lstat()
        record = {'mode': stat.S_IMODE(info.st_mode), 'uid': info.st_uid, 'gid': info.st_gid}
        if stat.S_ISLNK(info.st_mode):
            record.update(type='symlink', target=os.readlink(path))
        elif stat.S_ISDIR(info.st_mode):
            record['type'] = 'directory'
            with os.scandir(path) as children:
                pending.extend(Path(item.path) for item in children)
        elif stat.S_ISREG(info.st_mode):
            with path.open('rb') as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            record.update(type='file', size=info.st_size, sha256=digest)
        else:
            record.update(type='special', kind=stat.S_IFMT(info.st_mode), device=info.st_rdev)
        result[name] = record
    return result


def canonical_path(value):
    path = PurePosixPath(value)
    if not path.is_absolute() or '..' in path.parts:
        raise ValueError(f'Noncanonical declared path: {value}')
    return str(path)


def changes(before, after, exact, subtrees):
    exact = {canonical_path(value) for value in exact}
    subtrees = {canonical_path(value) for value in subtrees}
    if '/' in subtrees:
        raise ValueError('A whole-root mutation exemption is forbidden')
    approved, rejected = [], []
    for name in sorted(before.keys() | after.keys()):
        if before.get(name) == after.get(name):
            continue
        item = {'path': name, 'before': before.get(name), 'after': after.get(name)}
        permitted = name in exact or any(name == prefix or name.startswith(prefix + '/') for prefix in subtrees)
        (approved if permitted else rejected).append(item)
    return approved, rejected
