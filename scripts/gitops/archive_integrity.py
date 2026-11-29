"""Check every exported OCI blob before a native importer can observe it."""
import hashlib
import json
from pathlib import Path
import re
import tarfile


def verify_archive(path):
    path = Path(path)
    blobs = {}
    names = set()
    with tarfile.open(path, 'r:') as archive:
        for member in archive:
            name = member.name
            if member.isdir() and name in {'blobs', 'blobs/sha256'}:
                continue
            if name in names or not member.isfile():
                raise ValueError('Duplicate or non-regular OCI archive entry: ' + name)
            names.add(name)
            if name not in {'index.json', 'oci-layout', 'manifest.json'} and not re.fullmatch(r'blobs/sha256/[a-f0-9]{64}', name):
                raise ValueError('Unexpected OCI archive entry: ' + name)
            checksum = hashlib.sha256()
            size = 0
            stream = archive.extractfile(member)
            while chunk := stream.read(1024 * 1024):
                checksum.update(chunk)
                size += len(chunk)
            if size != member.size:
                raise ValueError('Truncated OCI archive entry: ' + name)
            if name.startswith('blobs/'):
                if checksum.hexdigest() != name.rsplit('/', 1)[1]:
                    raise ValueError('OCI blob checksum differs: ' + name)
                blobs[name.rsplit('/', 1)[1]] = size
        if not {'index.json', 'oci-layout'} <= names or not blobs:
            raise ValueError('Missing OCI layout, index or blobs')
        layout = json.load(archive.extractfile('oci-layout'))
        index = json.load(archive.extractfile('index.json'))
        if layout != {'imageLayoutVersion': '1.0.0'} or index.get('schemaVersion') != 2 or not index.get('manifests'):
            raise ValueError('Invalid OCI layout/index')
        for descriptor in index['manifests']:
            digest = descriptor.get('digest', '')
            if not re.fullmatch(r'sha256:[a-f0-9]{64}', digest) or blobs.get(digest[7:]) != descriptor.get('size'):
                raise ValueError('OCI index references an absent or wrong-size root')
    return {'archiveSha256': hashlib.sha256(path.read_bytes()).hexdigest(),
            'archiveBytes': path.stat().st_size, 'blobCount': len(blobs),
            'allPresentBlobsSizeAndSha256Verified': True}
