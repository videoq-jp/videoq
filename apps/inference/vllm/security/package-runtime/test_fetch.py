"""Exercise failed downloads without allowing a partial install input set."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('candidate_fetch', HERE / 'fetch.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Response(io.BytesIO):
    def geturl(self):
        return 'https://snapshot.ubuntu.com/payload'


class FetchTests(unittest.TestCase):
    def setUp(self):
        self.inputs = json.loads((HERE / 'inputs.json').read_text())
        for pin in self.inputs['osPackages'] + [self.inputs['pythonPatch']]:
            pin.update(size=4, sha256=hashlib.sha256(b'good').hexdigest())

    def run_fetch(self, data):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'verified'
            try:
                return module.fetch(self.inputs, output, lambda *a, **kw: Response(data))
            except ValueError:
                self.assertFalse(output.exists())
                self.assertEqual(list(Path(directory).iterdir()), [])
                raise

    def test_complete_set(self):
        self.assertEqual(self.run_fetch(b'good')['verifiedPayloads'], 16)

    def test_wrong_hash_same_length(self):
        with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
            self.run_fetch(b'evil')

    def test_truncated(self):
        with self.assertRaisesRegex(ValueError, 'size/type mismatch'):
            self.run_fetch(b'bad')

    def test_oversized(self):
        with self.assertRaisesRegex(ValueError, 'exceeds pinned size'):
            self.run_fetch(b'longer')

    def test_wrong_snapshot_origin(self):
        self.inputs['osPackages'][0]['url'] = 'https://attacker.invalid/apt.deb'
        with self.assertRaisesRegex(ValueError, 'snapshot payload'):
            self.run_fetch(b'good')

    def test_last_payload_failure_publishes_nothing(self):
        calls = []
        def opener(*args, **kwargs):
            calls.append(args[0].full_url)
            return Response(b'evil' if len(calls) == 16 else b'good')
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'verified'
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                module.fetch(self.inputs, output, opener)
            self.assertEqual(len(calls), 16)
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_insecure_redirect_rejected(self):
        class InsecureResponse(Response):
            def geturl(self):
                return 'http://snapshot.ubuntu.com/payload'
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'verified'
            with self.assertRaisesRegex(ValueError, 'Insecure payload redirect'):
                module.fetch(self.inputs, output, lambda *a, **kw: InsecureResponse(b'good'))
            self.assertFalse(output.exists())

    def test_existing_output_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'existing'
            output.mkdir()
            sentinel = output / 'sentinel'
            sentinel.write_text('keep')
            with self.assertRaisesRegex(ValueError, 'must not exist'):
                module.fetch(self.inputs, output)
            self.assertEqual(sentinel.read_text(), 'keep')

    def test_symlink_payload_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'target'
            target.write_bytes(b'good')
            link = Path(directory) / 'link'
            link.symlink_to(target)
            with self.assertRaisesRegex(ValueError, 'size/type mismatch'):
                module.verify(link, self.inputs['osPackages'][0])


if __name__ == '__main__':
    unittest.main()
