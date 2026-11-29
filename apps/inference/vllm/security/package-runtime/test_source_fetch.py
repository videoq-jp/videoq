import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from urllib.error import HTTPError
from urllib.request import Request

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('candidate_source_fetch', HERE / 'verify_kernel_sources.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class SourceFreshnessControls(unittest.TestCase):
    def setUp(self):
        self.record = {'cveMetadata': {'cveId': 'CVE-2025-22043', 'state': 'PUBLISHED'},
                       'containers': {'cna': {'providerMetadata': {'orgId': module.LINUX_CNA},
                           'affected': [{'product': 'Linux', 'vendor': 'Linux', 'programFiles': ['fs/smb/server/smb2pdu.c']}]}}}
        self.data = json.dumps(self.record).encode()
        self.row = {'id': 'CVE-2025-22043', 'source': module.source_url('CVE-2025-22043', 'a' * 40),
                    'sha256': hashlib.sha256(self.data).hexdigest(), 'programFiles': ['fs/smb/server/smb2pdu.c'], 'possibleExportedUapiPaths': []}
        self.inputs = {'cveListRevision': 'a' * 40, 'rows': [self.row]}

    def opener(self, data):
        def open_response(request, **kwargs):
            if request.full_url.startswith('https://api.github.com/'):
                return io.BytesIO(json.dumps({'sha': 'b' * 40}).encode())
            self.assertIn('/' + 'b' * 40 + '/', request.full_url)
            return io.BytesIO(data)
        return open_response

    def test_current_unchanged_record_is_published_with_revision(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'records'
            metadata = module.fetch_sources(self.inputs, output, self.opener(self.data))
            self.assertEqual(metadata['currentCveListRevision'], 'b' * 40)
            self.assertEqual((output / 'CVE-2025-22043.json').read_bytes(), self.data)

    def test_changed_current_record_cannot_silently_reuse_review(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'records'
            with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                module.fetch_sources(self.inputs, output, self.opener(self.data + b' '))
            self.assertFalse(output.exists())
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_existing_cache_is_preserved_and_unreviewed_url_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'records'
            output.mkdir()
            sentinel = output / 'keep'
            sentinel.write_text('unchanged')
            with self.assertRaisesRegex(ValueError, 'Fresh primary-record'):
                module.fetch_sources(self.inputs, output, self.opener(self.data))
            self.assertEqual(sentinel.read_text(), 'unchanged')
            self.row['source'] = 'https://unreviewed.invalid/CVE.json'
            with self.assertRaisesRegex(ValueError, 'Unreviewed primary-source URL'):
                module.fetch_sources(self.inputs, Path(directory) / 'other', self.opener(self.data))
            self.assertFalse((Path(directory) / 'other').exists())

    def test_read_token_is_sent_only_to_exact_revision_api(self):
        seen = []
        original = self.opener(self.data)
        def open_response(request, **kwargs):
            seen.append((request.full_url, request.get_header('Authorization')))
            return original(request, **kwargs)
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'records'
            module.fetch_sources(self.inputs, output, open_response, github_token='test-read-token')
            self.assertEqual(seen[0], (module.CURRENT_REVISION_URL, 'Bearer test-read-token'))
            self.assertEqual(len(seen), 2)
            self.assertIsNone(seen[1][1])
            self.assertNotIn('test-read-token', (output / 'fetch.json').read_text())

    def test_api_denial_is_not_replaced_by_stale_or_anonymous_fallback(self):
        seen = []
        def denied(request, **kwargs):
            seen.append(request.full_url)
            raise HTTPError(request.full_url, 403, 'rate limit exceeded', {}, None)
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / 'records'
            with self.assertRaises(HTTPError) as failure:
                module.fetch_sources(self.inputs, output, denied, github_token='test-read-token')
            failure.exception.close()
            self.assertEqual(seen, [module.CURRENT_REVISION_URL])
            self.assertFalse(output.exists())
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_redirect_cannot_forward_revision_credential(self):
        request = Request(module.CURRENT_REVISION_URL, headers={'Authorization': 'Bearer test-read-token'})
        for destination in ('https://unreviewed.invalid/', module.CURRENT_REVISION_URL + '?redirected=1'):
            self.assertIsNone(module.NoSourceRedirect().redirect_request(request, None, 302, 'redirect', {}, destination))


if __name__ == '__main__':
    unittest.main()
