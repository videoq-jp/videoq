import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location('retention', Path(__file__).with_name('retain-spa-transition-assets.py'))
retention = importlib.util.module_from_spec(spec)
spec.loader.exec_module(retention)


class RetentionTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.archive = self.root / 'previous.zip'
        self.destination = self.root / 'assets'
        files = {f'assets/chunk-{i}.js': b'public immutable' for i in range(426)}
        manifest = {'schema': 1, 'kind': 'immutable-spa-asset-seed', 'source': 'dc0e604b27074b9950ec86fc8f58caf0904b7d8b',
                    'files': [{'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
                              for name, data in files.items()]}
        self.raw = json.dumps(manifest).encode()
        retention.MANIFEST = self.root / 'manifest.json'
        retention.MANIFEST.write_bytes(self.raw)
        with zipfile.ZipFile(self.archive, 'w') as z:
            for name, data in files.items():
                z.writestr(name, data)
        self.pin()

    def pin(self):
        retention.ARCHIVE_SHA = hashlib.sha256(self.archive.read_bytes()).hexdigest()
        retention.MANIFEST_SHA = hashlib.sha256(self.raw).hexdigest()

    def test_keeps_assets_without_executable_worker(self):
        self.assertEqual(retention.retain(self.archive, self.destination)['retainedAssets'], 426)
        self.assertEqual(len(list(self.destination.rglob('*.js'))), 426)
        self.assertFalse((self.destination / 'worker').exists())

    def test_collision_aborts_before_writing_other_assets(self):
        target = self.destination / 'assets/chunk-1.js'
        target.parent.mkdir(parents=True)
        target.write_bytes(b'different')
        with self.assertRaisesRegex(ValueError, 'collision'):
            retention.retain(self.archive, self.destination)
        self.assertEqual(len(list(self.destination.rglob('*.js'))), 1)

    def test_tampered_archive_fails(self):
        with self.archive.open('ab') as output:
            output.write(b'tampered')
        with self.assertRaisesRegex(ValueError, 'archive digest'):
            retention.retain(self.archive, self.destination)

    def test_parent_entry_rejected_even_with_matching_digest(self):
        with zipfile.ZipFile(self.archive, 'a') as z:
            z.writestr('../escape', b'no')
        self.pin()
        with self.assertRaisesRegex(ValueError, 'unsafe entry'):
            retention.retain(self.archive, self.destination)
        self.assertFalse(self.destination.exists())

    def test_unlisted_worker_rejected_before_any_output(self):
        with zipfile.ZipFile(self.archive, 'a') as z:
            z.writestr('worker/index.js', b'never deploy')
        self.pin()
        with self.assertRaisesRegex(ValueError, 'payload count'):
            retention.retain(self.archive, self.destination)
        self.assertFalse(self.destination.exists())

    def test_inventory_tamper_rejected(self):
        retention.MANIFEST.write_bytes(self.raw + b' ')
        with self.assertRaisesRegex(ValueError, 'manifest digest'):
            retention.retain(self.archive, self.destination)
        self.assertFalse(self.destination.exists())


if __name__ == '__main__':
    unittest.main()
