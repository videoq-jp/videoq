import hashlib
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

from archive_integrity import verify_archive


class ArchiveIntegrityTests(unittest.TestCase):
    def archive(self, path, corruption=None):
        payload = b'blob contents' * 1000
        digest = hashlib.sha256(payload).hexdigest()
        entries = [('oci-layout', json.dumps({'imageLayoutVersion': '1.0.0'}).encode()),
                   ('index.json', json.dumps({'schemaVersion': 2, 'manifests': [
                       {'digest': 'sha256:' + digest, 'size': len(payload)}]}).encode()),
                   ('blobs/sha256/' + digest, payload)]
        with tarfile.open(path, 'w') as archive:
            for name, data in entries:
                member = tarfile.TarInfo(name)
                if corruption == 'link' and name.startswith('blobs/'):
                    member.type = tarfile.SYMTYPE
                    member.linkname = '/etc/passwd'
                    archive.addfile(member)
                    continue
                if corruption == 'checksum' and name.startswith('blobs/'):
                    data = b'X' + data[1:]
                member.size = len(data)
                archive.addfile(member, io.BytesIO(data))
                if corruption == 'duplicate' and name.startswith('blobs/'):
                    archive.addfile(member, io.BytesIO(data))

    def test_valid_real_bytes_and_archive_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'image.tar'
            self.archive(path)
            proof = verify_archive(path)
            self.assertEqual(proof['blobCount'], 1)
            self.assertEqual(proof['archiveSha256'], hashlib.sha256(path.read_bytes()).hexdigest())
            self.assertEqual(proof['archiveBytes'], path.stat().st_size)

    def test_corrupt_duplicate_link_and_truncated_exports_fail(self):
        with tempfile.TemporaryDirectory() as directory:
            for corruption in ['checksum', 'duplicate', 'link', 'truncated']:
                with self.subTest(corruption=corruption):
                    path = Path(directory) / 'image.tar'
                    self.archive(path, corruption)
                    if corruption == 'truncated':
                        path.write_bytes(path.read_bytes()[:4096])
                    with self.assertRaises((ValueError, tarfile.TarError)):
                        verify_archive(path)
