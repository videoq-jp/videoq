import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
DIRECTORY = ROOT / 'apps/worker/security/ffmpeg-lambda'
SPEC = importlib.util.spec_from_file_location('ffmpeg_dependency_download', DIRECTORY / 'download.py')
download = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(download)


class DependencyDownload(unittest.TestCase):
    def fixture(self, payload=b'verified archive'):
        pins = json.loads((DIRECTORY / 'pins.json').read_text())
        pins['architectures']['arm64']['archiveSha256'] = hashlib.sha256(payload).hexdigest()
        return json.dumps(pins)

    def test_verified_file_is_atomic_and_no_credentials_are_sent(self):
        payload = b'verified archive'
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'archive.tar.xz'
            with patch.object(Path, 'read_text', return_value=self.fixture(payload)), \
                    patch.object(download, 'urlopen', return_value=io.BytesIO(payload)) as request, \
                    patch.dict(os.environ, {'GH_TOKEN': 'unused-test-token', 'GITHUB_TOKEN': 'unused-test-token'}):
                result = download.download('arm64', output)
            self.assertEqual(output.read_bytes(), payload)
            self.assertEqual(result['sha256'], hashlib.sha256(payload).hexdigest())
            self.assertEqual(result['bytes'], len(payload))
            argument = request.call_args.args[0]
            self.assertEqual(argument.full_url, download.RELEASE + 'ffmpeg-n9.1-6-gb2efecda3d-linuxarm64-lgpl-9.1.tar.xz')
            self.assertIsNone(argument.get_header('Authorization'))
            self.assertEqual(list(Path(directory).iterdir()), [output])

    def test_wrong_checksum_never_leaves_an_accepted_or_partial_file(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(Path, 'read_text', return_value=self.fixture()), \
                    patch.object(download, 'urlopen', return_value=io.BytesIO(b'wrong archive')):
                with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                    download.download('arm64', Path(directory) / 'archive.tar.xz')
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_oversized_response_is_rejected_before_acceptance(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(Path, 'read_text', return_value=self.fixture()), \
                    patch.object(download, 'MAX_ARCHIVE_BYTES', 8), \
                    patch.object(download, 'urlopen', return_value=io.BytesIO(b'123456789')):
                with self.assertRaisesRegex(ValueError, 'size limit'):
                    download.download('arm64', Path(directory) / 'archive.tar.xz')
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_transport_failure_never_leaves_a_file(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch.object(Path, 'read_text', return_value=self.fixture()), \
                    patch.object(download, 'urlopen', side_effect=OSError('fixture transport failed')):
                with self.assertRaisesRegex(OSError, 'fixture transport failed'):
                    download.download('arm64', Path(directory) / 'archive.tar.xz')
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_existing_download_is_not_overwritten_or_requested(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'archive.tar.xz'
            output.write_bytes(b'previous verified archive')
            with patch.object(download, 'urlopen') as request:
                with self.assertRaisesRegex(ValueError, 'must not exist'):
                    download.download('arm64', output)
            request.assert_not_called()
            self.assertEqual(output.read_bytes(), b'previous verified archive')
