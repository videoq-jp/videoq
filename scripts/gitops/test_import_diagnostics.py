import subprocess
import unittest
from unittest.mock import patch

from test_image_store_integration import native_import_diagnostics


class ImportDiagnostics(unittest.TestCase):
    def test_failed_log_collection_still_collects_state_without_masking_failure(self):
        good = subprocess.CompletedProcess([], 0, 'registry:tag sha256:example\n', '')
        with patch('test_image_store_integration.subprocess.run', side_effect=[
                subprocess.TimeoutExpired('docker logs', 30), good, good, good]) as run:
            try:
                raise AssertionError('original native import failure')
            except AssertionError:
                report = native_import_diagnostics('disposable-node')
                with self.assertRaisesRegex(AssertionError, 'original native import failure'):
                    raise
        self.assertIn('TimeoutExpired', report)
        self.assertIn('registry:tag', report)
        self.assertEqual(run.call_count, 4)

    def test_log_scope_and_credential_lines_are_filtered_from_every_command(self):
        text = ('unrelated bootstrap line\nImporting archive.tar\n'
                'image event K3S_TOKEN=fixture\nPASSWORD=fixture\n'
                'secret=fixture\nkubeconfig=fixture\nwatcher completed\n')
        with patch('test_image_store_integration.subprocess.run',
                   return_value=subprocess.CompletedProcess([], 0, text, '')):
            report = native_import_diagnostics('disposable-node')
        self.assertIn('Importing archive.tar', report)
        self.assertIn('watcher completed', report)
        for marker in ['K3S_TOKEN', 'PASSWORD', 'secret=', 'kubeconfig=']:
            self.assertNotIn(marker, report)

    def test_missing_docker_is_diagnostic_unavailability_not_a_new_failure(self):
        with patch('test_image_store_integration.subprocess.run', side_effect=FileNotFoundError('fixture')):
            report = native_import_diagnostics('disposable-node')
        self.assertEqual(report.count('FileNotFoundError'), 4)
