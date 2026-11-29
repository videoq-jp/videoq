import importlib.util
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('worker_backport_controls', Path(__file__).with_name('check-worker-backport-controls.py'))
controls = importlib.util.module_from_spec(spec)
spec.loader.exec_module(controls)


class BackportControls(unittest.TestCase):
    def test_stale_reports_are_not_reused(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)
            (target / 'report.json').write_text('{"old_success":true}')
            with patch.object(controls.runtime, 'verify_local') as verify:
                with self.assertRaisesRegex(ValueError, 'new empty directory'):
                    controls.check('candidate:test', target)
            verify.assert_not_called()

    def test_build_setup_failure_is_not_a_detected_mutation(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'results'
            with patch.object(controls.runtime, 'verify_local', return_value={'baseline': True}) as verify, \
                    patch.object(controls.subprocess, 'run', return_value=SimpleNamespace(returncode=1, stdout='', stderr='registry unavailable')):
                with self.assertRaisesRegex(RuntimeError, 'setup failed'):
                    controls.check('candidate:test', target)
            verify.assert_called_once_with('candidate:test')
            self.assertFalse((target / 'report.json').exists())

    def test_wrong_failures_and_escaped_mutations_cannot_produce_a_report(self):
        expected = 'Loaded hashlib binary differs from backport receipt'
        for code, error in [(125, expected), (1, 'unrelated setup failure'), (0, '')]:
            with self.subTest(code=code, error=error), tempfile.TemporaryDirectory() as directory:
                target = Path(directory) / 'results'
                baseline = {'baseline': True}
                mutation = baseline if code == 0 else subprocess.CalledProcessError(code, ['docker'], output='', stderr=error)
                with patch.object(controls.runtime, 'verify_local', side_effect=[baseline, mutation]), \
                        patch.object(controls.subprocess, 'run', return_value=SimpleNamespace(returncode=0, stdout='', stderr='')):
                    with self.assertRaisesRegex(RuntimeError, 'Wrong negative-control failure|escaped'):
                        controls.check('candidate:test', target)
                self.assertFalse((target / 'report.json').exists())
