import importlib.util
import json
from pathlib import Path
import sys
import subprocess
import signal
import time
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('observer', Path(__file__).with_name('observe-storybook-install.py'))
observer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(observer)


class ObservationTests(unittest.TestCase):
    def test_private_output_and_exit_preserved(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root) / 'observation'
            code = observer.run(directory, [sys.executable, '-c', 'print("token-secret https://private.invalid"); raise SystemExit(7)'])
            self.assertEqual(code, 7)
            result = observer.summary(directory)
            self.assertTrue(result['complete'])
            self.assertEqual(result['exit_code'], 7)
            self.assertNotIn('secret', json.dumps(result))
            self.assertNotIn('private.invalid', json.dumps(result))
            self.assertIsNotNone(result['cpu_ms'])
            with self.assertRaises(FileExistsError):
                observer.run(directory, [sys.executable, '-c', 'pass'])

    def test_partial_timing_allowlist_and_missing_state(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root)
            (directory / 'logs').mkdir()
            (directory / 'logs' / 'x-debug-0.log').write_text('1 timing reify:loadTrees Completed in 12ms\n2 timing https://token-secret Completed in 99ms\n3 timing npm Completed in 999ms token-secret\n')
            result = observer.summary(directory)
            self.assertFalse(result['complete'])
            self.assertIsNone(result['exit_code'])
            self.assertEqual(result['phases_ms'], {'reify:loadTrees': 12})
            self.assertNotIn('secret', json.dumps(result))

    def test_json_bad_numbers_extra_fields_and_symlink_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root)
            (directory / 'logs').mkdir()
            (directory / 'state.json').write_text('{"complete":true,"exit_code":"0 token-secret","elapsed_ms":true}')
            (directory / 'logs' / 'x-timing.json').write_text(json.dumps({'timers': {'reify': 42, 'npm': float('nan'), 'idealTree': -1, 'token-secret': 20}, 'secret': 'hidden'}))
            result = observer.summary(directory)
            self.assertFalse(result['complete'])
            self.assertEqual(result['phases_ms'], {'reify': 42})
            self.assertIsNone(result['elapsed_ms'])
            (directory / 'logs' / 'x-timing.json').unlink()
            (directory / 'logs' / 'x-timing.json').symlink_to(directory / 'state.json')
            self.assertEqual(observer.summary(directory)['phases_ms'], {})

    def test_signal_exit_not_success(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root) / 'observation'
            code = observer.run(directory, [sys.executable, '-c', 'import os,signal; os.kill(os.getpid(),signal.SIGTERM)'])
            self.assertEqual(code, 143)
            self.assertEqual(observer.summary(directory)['exit_code'], 143)

    def test_parent_cancel_forwarded(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root) / 'observation'
            code = ('import runpy,sys; from pathlib import Path; '
                    'm=runpy.run_path(sys.argv[1]); '
                    'sys.exit(m["run"](Path(sys.argv[2]), '
                    '[sys.executable,"-c","import time; time.sleep(30)"]))')
            process = subprocess.Popen([sys.executable, '-c', code, str(Path(observer.__file__)), str(directory)],
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            try:
                for _ in range(100):
                    if (directory / 'private-output').exists():
                        break
                    time.sleep(0.02)
                # Wait for the wrapper's first child poll/state update.
                time.sleep(0.1)
                process.send_signal(signal.SIGTERM)
                stdout, stderr = process.communicate(timeout=5)
                self.assertEqual(process.returncode, 143)
                self.assertEqual(stdout + stderr, b'')
                self.assertEqual(observer.summary(directory)['exit_code'], 143)
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()


if __name__ == '__main__':
    unittest.main()
