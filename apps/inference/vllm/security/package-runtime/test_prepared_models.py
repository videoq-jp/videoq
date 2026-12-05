"""Synthetic filesystem/process boundary tests; never GPU qualification."""
import copy
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[5]
spec = importlib.util.spec_from_file_location('prepared_controller', ROOT / '.github/scripts/vllm-model-smoke.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PreparedModelControls(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.models = self.root / 'models'
        self.models.mkdir()
        self.profile = {'image': 'synthetic-unit-fixture', 'models': {}}
        for role, letter in zip(('chat', 'embedding', 'whisper'), ('a', 'b', 'c')):
            revision = letter * 40
            directory = self.models / revision
            directory.mkdir()
            (directory / 'config.json').write_text('{}')
            (directory / 'model.safetensors').write_bytes(b'unit')
            identity = {'repo': 'fixture/' + role, 'revision': revision, 'file': '', 'sha256': ''}
            (directory / '.videoq-model.json').write_text(json.dumps({
                'identity': identity, 'files': {'config.json': 2, 'model.safetensors': 4}}))
            self.profile['models'][role] = {'repository': identity['repo'], 'revision': revision}

    def test_all_bytes_are_bound_even_for_same_size_mutation_and_recovery(self):
        before = module.model_inventory(self.profile, self.models)
        self.assertEqual(before['status'], 'model-inventory-prepared-not-gpu-qualification')
        target = self.models / ('a' * 40) / 'model.safetensors'
        target.write_bytes(b'evil')
        self.assertNotEqual(before, module.model_inventory(self.profile, self.models))
        target.write_bytes(b'unit')
        self.assertEqual(before, module.model_inventory(self.profile, self.models))

    def test_foreign_identity_extra_file_and_symlink_are_rejected(self):
        directory = self.models / ('a' * 40)
        marker = directory / '.videoq-model.json'
        original = marker.read_text()
        data = json.loads(original)
        data['identity']['repo'] = 'foreign/model'
        marker.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, 'identity differs'):
            module.model_inventory(self.profile, self.models)
        marker.write_text(original)
        extra = directory / 'unexpected.json'
        extra.write_text('{}')
        with self.assertRaisesRegex(ValueError, 'inventory changed'):
            module.model_inventory(self.profile, self.models)
        extra.unlink()
        target = directory / 'model.safetensors'
        outside = self.root / 'outside'
        outside.write_bytes(b'unit')
        target.unlink()
        target.symlink_to(outside)
        with self.assertRaisesRegex(ValueError, 'symlink|path or size'):
            module.model_inventory(self.profile, self.models)
        target.unlink()
        target.write_bytes(b'unit')
        (directory / 'unexpected-directory').symlink_to(self.root, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, 'symlink'):
            module.model_inventory(self.profile, self.models)

    def test_missing_role_and_unsafe_manifest_paths_fail(self):
        partial = copy.deepcopy(self.profile)
        del partial['models']['chat']
        with self.assertRaisesRegex(ValueError, 'All three'):
            module.model_inventory(partial, self.models)
        marker = self.models / ('a' * 40) / '.videoq-model.json'
        data = json.loads(marker.read_text())
        data['files']['../escape.safetensors'] = 4
        marker.write_text(json.dumps(data))
        with self.assertRaises(ValueError):
            module.model_inventory(self.profile, self.models)

    def test_empty_duplicate_and_partial_prepared_roles_never_pass_or_start_processes(self):
        profile = self.root / 'profile.json'
        profile.write_text(json.dumps(self.profile))
        client = self.root / 'client.js'
        client.write_text('// unit fixture')
        cases = [('', None)] + [(roles, self.root / 'not-read.json') for roles in ('', 'chat,chat', 'chat', 'unknown')]
        for roles, inventory in cases:
            with self.subTest(roles=roles), patch.object(module.subprocess, 'run') as run, patch.object(module.subprocess, 'Popen') as start:
                args = SimpleNamespace(profile=profile, client=client, report=self.root / 'report.json',
                                       roles=roles, prepared_model_inventory=inventory)
                self.assertFalse(module.run(args))
                report = json.loads(args.report.read_text())
                self.assertEqual(report['status'], 'failed')
                self.assertEqual(report['failedCheck'], 'servingPreflight')
                self.assertEqual(report['models'], {})
                run.assert_not_called()
                start.assert_not_called()


class ProcessMountControls(unittest.TestCase):
    def setUp(self):
        self.identity = {'uid': 10001, 'euid': 10001, 'gid': 10001, 'egid': 10001, 'groups': [10001]}
        self.status = 'CapEff:\t0\nCapPrm:\t0\nCapBnd:\t0\nNoNewPrivs:\t1\nSeccomp:\t2\n'
        self.mounts = '1 0 0:1 / / ro - overlay overlay rw\n2 1 0:2 / /models ro - ext4 disk rw\n3 1 0:3 / /stage ro - ext4 disk rw\n'
        self.paths = ['/', '/models', '/models/revision/model.safetensors', '/stage/inventory.json']

    def test_readonly_mount_flag_is_checked_separately_from_superblock_flag(self):
        result = module.serving_constraints(self.status, self.mounts, self.identity, self.paths)
        self.assertTrue(result['capabilitiesEmpty'])
        self.assertEqual(result['readOnlyPathsChecked'], 4)

    def test_root_supplementary_groups_capabilities_and_disabled_guards_fail(self):
        for key in ('uid', 'euid', 'gid', 'egid', 'groups'):
            identity = dict(self.identity, **{key: [0] if key == 'groups' else 0})
            with self.subTest(key=key), self.assertRaises(ValueError):
                module.serving_constraints(self.status, self.mounts, identity, self.paths)
        for old, new in [('CapEff:\t0', 'CapEff:\t1'), ('CapPrm:\t0', 'CapPrm:\t1'),
                         ('CapBnd:\t0', 'CapBnd:\t1'), ('NoNewPrivs:\t1', 'NoNewPrivs:\t0'),
                         ('Seccomp:\t2', 'Seccomp:\t0')]:
            with self.subTest(field=old), self.assertRaises(ValueError):
                module.serving_constraints(self.status.replace(old, new), self.mounts, self.identity, self.paths)

    def test_rw_root_models_and_nested_file_mount_fail_then_recover(self):
        for source in (self.mounts.replace('/ / ro', '/ / rw'), self.mounts.replace('/ /models ro', '/ /models rw'),
                       self.mounts + '4 2 0:4 / /models/revision/model.safetensors rw - ext4 disk rw\n',
                       self.mounts + '4 2 0:4 / /models/revision/.cache rw - ext4 disk rw\n'):
            with self.assertRaisesRegex(ValueError, 'read-only'):
                module.serving_constraints(self.status, source, self.identity, self.paths)
        module.serving_constraints(self.status, self.mounts, self.identity, self.paths)

    def test_ambiguous_or_missing_mount_evidence_is_not_a_pass(self):
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            module.serving_constraints(self.status, self.mounts + self.mounts, self.identity, self.paths)
        with self.assertRaisesRegex(ValueError, 'Missing'):
            module.serving_constraints(self.status, '', self.identity, self.paths)


if __name__ == '__main__':
    unittest.main()
