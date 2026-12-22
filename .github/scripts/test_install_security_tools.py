import hashlib
import importlib.util
import io
import json
from pathlib import Path
import unittest
import urllib.error
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('installer', Path(__file__).with_name('install-security-tools.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class ScannerDownloadTests(unittest.TestCase):
    def fixture(self):
        raw = b'reviewed archive'
        digest = hashlib.sha256(raw).hexdigest()
        metadata = {'id': 756374295, 'name': 'grype_0.122.0_linux_arm64.tar.gz',
                    'state': 'uploaded', 'digest': 'sha256:' + digest,
                    'browser_download_url': 'https://github.com/anchore/grype/releases/download/v0.122.0/grype_0.122.0_linux_arm64.tar.gz'}
        return raw, digest, metadata

    def test_primary_and_404_same_asset_fallback(self):
        raw, digest, metadata = self.fixture()
        with patch.dict(m.PINS, grype=('0.122.0', {'linux_arm64': digest})):
            with patch.object(m.urllib.request, 'urlopen', return_value=io.BytesIO(raw)) as fetch:
                self.assertEqual(m.download('grype', 'linux_arm64'), raw)
                self.assertEqual(fetch.call_count, 1)
            with patch.object(m.urllib.request, 'urlopen', side_effect=[
                    urllib.error.HTTPError('primary', 404, 'missing', {}, None),
                    io.BytesIO(json.dumps(metadata).encode()), io.BytesIO(raw)]) as fetch:
                self.assertEqual(m.download('grype', 'linux_arm64'), raw)
                self.assertEqual(fetch.call_count, 3)
                request = fetch.call_args_list[2].args[0]
                self.assertEqual(request.full_url, 'https://api.github.com/repos/anchore/grype/releases/assets/756374295')
                self.assertEqual(request.get_header('Accept'), 'application/octet-stream')

    def test_changed_authority_is_rejected_before_binary_download(self):
        raw, digest, metadata = self.fixture()
        for field, value in [('id', 1), ('name', 'other.tar.gz'), ('state', 'new'),
                             ('digest', 'sha256:' + '0' * 64), ('browser_download_url', 'https://other.example/archive')]:
            changed = {**metadata, field: value}
            with self.subTest(field=field), patch.dict(m.PINS, grype=('0.122.0', {'linux_arm64': digest})), patch.object(m.urllib.request, 'urlopen', side_effect=[
                    urllib.error.HTTPError('primary', 404, 'missing', {}, None), io.BytesIO(json.dumps(changed).encode())]) as fetch:
                with self.assertRaises(ValueError): m.download('grype', 'linux_arm64')
                self.assertEqual(fetch.call_count, 2)

    def test_non404_and_checksum_failure_never_fallback(self):
        for code in (401, 403, 429, 500):
            with self.subTest(code=code), patch.object(m.urllib.request, 'urlopen', side_effect=urllib.error.HTTPError('primary', code, 'failure', {}, None)) as fetch:
                with self.assertRaises(urllib.error.HTTPError): m.download('grype', 'linux_arm64')
                self.assertEqual(fetch.call_count, 1)
        with patch.object(m.urllib.request, 'urlopen', return_value=io.BytesIO(b'wrong')) as fetch:
            with self.assertRaises(ValueError): m.download('grype', 'linux_arm64')
            self.assertEqual(fetch.call_count, 1)

    def test_fallback_wrong_bytes_and_second_failure_propagate(self):
        raw, digest, metadata = self.fixture()
        for result in (io.BytesIO(b'wrong'), urllib.error.HTTPError('asset', 404, 'missing', {}, None)):
            with patch.dict(m.PINS, grype=('0.122.0', {'linux_arm64': digest})), patch.object(m.urllib.request, 'urlopen', side_effect=[
                    urllib.error.HTTPError('primary', 404, 'missing', {}, None), io.BytesIO(json.dumps(metadata).encode()), result]) as fetch:
                with self.assertRaises((ValueError, urllib.error.HTTPError)): m.download('grype', 'linux_arm64')
                self.assertEqual(fetch.call_count, 3)
