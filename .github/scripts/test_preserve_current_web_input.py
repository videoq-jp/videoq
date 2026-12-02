import copy
import datetime
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('custody', Path(__file__).with_name('preserve-current-web-input.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class CustodyAuthority(unittest.TestCase):
    def setUp(self):
        self.now = datetime.datetime(2026, 12, 2, tzinfo=datetime.timezone.utc)
        self.artifact = {'id': module.ARTIFACT, 'name': 'application-' + module.SOURCE,
                         'digest': 'sha256:' + module.DIGEST, 'expired': False,
                         'expires_at': '2026-12-02T21:33:51Z',
                         'workflow_run': {'id': module.RUN, 'repository_id': module.REPOSITORY,
                                          'head_repository_id': module.REPOSITORY,
                                          'head_sha': module.SOURCE, 'head_branch': 'main'}}
        self.run = {'id': module.RUN, 'repository': {'id': module.REPOSITORY},
                    'head_repository': {'id': module.REPOSITORY}, 'head_sha': module.SOURCE,
                    'head_branch': 'main', 'path': '.github/workflows/cd.yml',
                    'event': 'workflow_run', 'run_attempt': 1,
                    'status': 'completed', 'conclusion': 'success'}

    def test_exact_original(self):
        module.validate_metadata(self.artifact, self.run, self.now)

    def test_refuse_authority_substitution(self):
        for key, value in [('id', 1), ('name', 'application-latest'), ('digest', 'sha256:' + '0'*64),
                           ('expired', True), ('expires_at', '2026-12-01T00:00:00Z')]:
            with self.subTest(key=key):
                changed = copy.deepcopy(self.artifact)
                changed[key] = value
                with self.assertRaises(AssertionError):
                    module.validate_metadata(changed, self.run, self.now)

    def test_refuse_other_or_failed_run(self):
        for key, value in [('id', 1), ('head_sha', '0'*40), ('head_branch', 'untrusted'),
                           ('path', '.github/workflows/ci.yml'), ('event', 'workflow_dispatch'),
                           ('run_attempt', 2), ('status', 'in_progress'), ('conclusion', 'failure')]:
            with self.subTest(key=key):
                changed = copy.deepcopy(self.run)
                changed[key] = value
                with self.assertRaises(AssertionError):
                    module.validate_metadata(self.artifact, changed, self.now)

    def test_refuse_other_repository(self):
        changed = copy.deepcopy(self.artifact)
        changed['workflow_run']['head_repository_id'] = 1
        with self.assertRaises(AssertionError):
            module.validate_metadata(changed, self.run, self.now)


if __name__ == '__main__':
    unittest.main()
