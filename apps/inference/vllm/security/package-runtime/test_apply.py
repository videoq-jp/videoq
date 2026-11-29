"""Safety controls for destructive native-file preflight; no host package edits."""
import hashlib
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location('candidate_apply', HERE / 'apply.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
sys.path.pop(0)


class NativePreflightTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name).resolve()
        self.directories = [self.root / str(index) for index in range(4)]
        for directory in self.directories:
            directory.mkdir()
        self.binary = self.directories[0] / 'libavcodec.so'
        self.binary.write_bytes(b'original')
        self.inputs = {'existingMaskedDirectoriesToRemove': [str(p) for p in self.directories],
                       'requiredOriginalNativeBinaries': [{'path': str(self.binary),
                           'sha256': hashlib.sha256(b'original').hexdigest()}]}
        self.masks = patch.object(module, 'MASKS', set(self.inputs['existingMaskedDirectoriesToRemove']))
        self.masks.start()
        self.addCleanup(self.masks.stop)

    def test_original_and_recovery(self):
        self.assertEqual(module.native_paths(self.inputs), self.inputs['existingMaskedDirectoriesToRemove'])
        self.binary.write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
            module.native_paths(self.inputs)
        self.binary.write_bytes(b'original')
        module.native_paths(self.inputs)

    def test_unapproved_removal_root(self):
        self.inputs['existingMaskedDirectoriesToRemove'][0] = str(self.root)
        with self.assertRaisesRegex(ValueError, 'scope differs'):
            module.native_paths(self.inputs)
        self.assertTrue(self.binary.exists())

    def test_directory_symlink(self):
        original = self.directories[3]
        original.rmdir()
        original.symlink_to(self.directories[2], target_is_directory=True)
        with self.assertRaisesRegex(ValueError, 'Unsafe native directory'):
            module.native_paths(self.inputs)

    def test_binary_symlink_escape(self):
        outside = self.root / 'outside.so'
        outside.write_bytes(b'original')
        self.binary.unlink()
        self.binary.symlink_to(outside)
        with self.assertRaisesRegex(ValueError, 'escaped removal scope'):
            module.native_paths(self.inputs)
        self.assertEqual(outside.read_bytes(), b'original')

    def test_internal_soname_symlink_allowed(self):
        target = self.binary.with_name('real.so')
        self.binary.rename(target)
        self.binary.symlink_to('real.so')
        module.native_paths(self.inputs)


if __name__ == '__main__':
    unittest.main()
