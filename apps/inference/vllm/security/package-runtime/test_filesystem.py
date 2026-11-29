import importlib.util
from pathlib import Path
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('candidate_filesystem', HERE / 'filesystem.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class FilesystemControls(unittest.TestCase):
    def test_unrelated_mutation_and_recovery(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'allowed').write_bytes(b'old')
            (root / 'engine').write_bytes(b'original')
            before = module.snapshot(root)
            (root / 'allowed').write_bytes(b'new')
            (root / 'engine').write_bytes(b'mutant')
            approved, rejected = module.changes(before, module.snapshot(root), {'/allowed'}, set())
            self.assertEqual([p['path'] for p in approved], ['/allowed'])
            self.assertEqual([p['path'] for p in rejected], ['/engine'])
            (root / 'engine').write_bytes(b'original')
            self.assertEqual(module.changes(before, module.snapshot(root), {'/allowed'}, set())[1], [])

    def test_prefix_boundary_and_removal(self):
        before = {'/codec/file': {'sha256': 'old'}, '/codec-other/file': {'sha256': 'keep'}}
        approved, rejected = module.changes(before, {}, set(), {'/codec'})
        self.assertEqual([p['path'] for p in approved], ['/codec/file'])
        self.assertEqual([p['path'] for p in rejected], ['/codec-other/file'])

    def test_symlink_not_followed_and_mode_is_measured(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'link').symlink_to('/outside-build-scope')
            (root / 'file').write_bytes(b'fixed')
            before = module.snapshot(root)
            self.assertEqual(before['/link']['target'], '/outside-build-scope')
            (root / 'file').chmod(0o600)
            after = module.snapshot(root)
            self.assertNotEqual(before['/file']['mode'], after['/file']['mode'])

    def test_excluded_scratch_does_not_exempt_other_paths(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'tmp').mkdir()
            (root / '.hidden').write_bytes(b'retain')
            inventory = module.snapshot(root)
            self.assertNotIn('/tmp', inventory)
            self.assertIn('/.hidden', inventory)

    def test_no_root_exemption_or_parent_traversal(self):
        with self.assertRaises(ValueError):
            module.changes({}, {}, set(), {'/'})
        with self.assertRaises(ValueError):
            module.changes({}, {}, {'/usr/../engine'}, set())


if __name__ == '__main__':
    unittest.main()
