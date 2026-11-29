import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('candidate_compatibility_probe', HERE / 'probe.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class CompatibilityDiagnostics(unittest.TestCase):
    def test_failed_cli_keeps_previous_checks_and_stderr(self):
        failure = subprocess.CalledProcessError(1, ['python3', '-m', 'vllm.entrypoints.cli.main', '--help'], output='partial output', stderr='specific CLI failure')
        with patch.object(module, 'command', side_effect=failure):
            report = module.execute_checks([('crypto', lambda: {'vectors': 'passed'}), ('vllmCli', module.vllm_cli), ('mustNotRun', lambda: self.fail())])
        self.assertEqual(report['status'], 'failed')
        self.assertEqual(report['failedCheck'], 'vllmCli')
        self.assertEqual(report['checks']['crypto'], {'vectors': 'passed'})
        self.assertEqual(report['returnCode'], 1)
        self.assertEqual(report['stderrTail'], 'specific CLI failure')
        self.assertEqual(report['stdoutTail'], 'partial output')
        self.assertFalse(report['gpuExecution'])

    def test_timeout_is_not_success_and_handles_binary_output(self):
        def timeout():
            raise subprocess.TimeoutExpired(['vllm', '--help'], 120, output=b'prefix', stderr=b'blocked')
        report = module.execute_checks([('vllmCli', timeout)])
        self.assertEqual(report['status'], 'failed')
        self.assertEqual(report['stdoutTail'], 'prefix')
        self.assertEqual(report['stderrTail'], 'blocked')

    def test_successful_diagnostic_is_not_gpu_approval(self):
        with patch.object(module, 'command', return_value='usage: vllm {serve,chat}'):
            report = module.probe(cli_only=True)
        self.assertEqual(report['status'], 'passed')
        self.assertTrue(report['diagnosticOnly'])
        self.assertFalse(report['gpuExecution'])
        self.assertEqual(set(report['checks']), {'vllmCli'})

    def test_upstream_cpu_stop_remains_unmet_until_gpu_run(self):
        failure = subprocess.CalledProcessError(1, ['python3', '-m', 'vllm.entrypoints.cli.main', '--help'],
            stderr='File "/site/vllm/config/device.py", line 55\nRuntimeError: Failed to infer device type, enable logging\n')
        with patch.object(module, 'command', side_effect=failure), patch.object(module, 'no_cuda_device', return_value=True):
            report = module.execute_checks([('crypto', lambda: {'vectors': 'passed'}), ('vllmCli', module.vllm_cli)], cpu_only=True)
            strict = module.execute_checks([('vllmCli', module.vllm_cli)])
        self.assertEqual(report['status'], 'cpu-checks-passed-gpu-cli-pending')
        self.assertFalse(report['cliCheckSatisfied'])
        self.assertEqual(report['deferredChecks'], ['vllmCli'])
        self.assertIn('Failed to infer device type', report['stderrTail'])
        self.assertEqual(strict['status'], 'failed')

    def test_other_cli_failures_and_visible_gpu_are_not_deferred(self):
        for stderr, no_gpu in [('ABI mismatch', True),
                ('File "/site/vllm/config/device.py"\nRuntimeError: Failed to infer device type, enable logging', False)]:
            failure = subprocess.CalledProcessError(1, ['vllm', '--help'], stderr=stderr)
            with patch.object(module, 'command', side_effect=failure), patch.object(module, 'no_cuda_device', return_value=no_gpu):
                report = module.execute_checks([('vllmCli', module.vllm_cli)], cpu_only=True)
            self.assertEqual(report['status'], 'failed')
            self.assertFalse(report['cliCheckSatisfied'])

    def test_empty_successful_command_is_rejected(self):
        with patch.object(module, 'command', return_value=''):
            report = module.probe(cli_only=True)
        self.assertEqual(report['status'], 'failed')
        self.assertEqual(report['errorType'], 'ValueError')


if __name__ == '__main__':
    unittest.main()
