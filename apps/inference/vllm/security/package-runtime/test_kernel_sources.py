import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('candidate_kernel_sources', HERE / 'verify_kernel_sources.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class KernelSourceControls(unittest.TestCase):
    def setUp(self):
        self.revision = 'a' * 40
        self.identifier = 'CVE-2025-22043'
        self.record = {'cveMetadata': {'cveId': self.identifier, 'state': 'PUBLISHED'},
                       'containers': {'cna': {'providerMetadata': {'orgId': module.LINUX_CNA},
                           'affected': [{'product': 'Linux', 'vendor': 'Linux', 'programFiles': ['fs/smb/server/smb2pdu.c']}]}}}
        self.data = json.dumps(self.record).encode()
        self.row = {'id': self.identifier, 'source': f'https://raw.githubusercontent.com/CVEProject/cvelistV5/{self.revision}/cves/2025/22xxx/{self.identifier}.json',
                    'sha256': hashlib.sha256(self.data).hexdigest(), 'programFiles': ['fs/smb/server/smb2pdu.c'], 'possibleExportedUapiPaths': []}

    def test_record_and_recovery_after_mutation(self):
        module.verify_record(self.row, self.data, self.revision)
        with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
            module.verify_record(self.row, self.data + b' ', self.revision)
        module.verify_record(self.row, self.data, self.revision)

    def test_internal_and_exported_namespaces_are_distinct(self):
        self.assertIsNone(module.exported_uapi_path('include/linux/bpf.h'))
        self.assertEqual(module.exported_uapi_path('include/uapi/linux/bpf.h'), '/usr/include/linux/bpf.h')
        self.assertEqual(module.exported_uapi_path('arch/x86/include/uapi/asm/bitsperlong.h'), '/usr/include/x86_64-linux-gnu/asm/bitsperlong.h')
        with self.assertRaisesRegex(ValueError, 'Unreviewed architecture'):
            module.exported_uapi_path('arch/arm64/include/uapi/asm/hwcap.h')

    def test_changed_provider_even_if_row_is_rehashed(self):
        self.record['containers']['cna']['providerMetadata']['orgId'] = 'other'
        data = json.dumps(self.record).encode()
        self.row['sha256'] = hashlib.sha256(data).hexdigest()
        with self.assertRaisesRegex(ValueError, 'identity/provider/state'):
            module.verify_record(self.row, data, self.revision)

    def test_missing_primary_program_files(self):
        self.record['containers']['cna']['affected'][0]['programFiles'] = []
        data = json.dumps(self.record).encode()
        self.row.update(sha256=hashlib.sha256(data).hexdigest(), programFiles=[])
        with self.assertRaisesRegex(ValueError, 'Missing or changed'):
            module.verify_record(self.row, data, self.revision)

    def test_changed_uapi_mapping(self):
        self.row['possibleExportedUapiPaths'] = ['/usr/include/linux/smb2pdu.c']
        with self.assertRaisesRegex(ValueError, 'UAPI mapping differs'):
            module.verify_record(self.row, self.data, self.revision)

    def test_missing_or_duplicate_scan_coverage(self):
        inputs = {'package': 'linux-libc-dev', 'version': '6.8.0-151.151', 'cveListRevision': self.revision, 'rows': [self.row]}
        raw = {'matches': [{'artifact': {'name': inputs['package'], 'version': inputs['version']}, 'vulnerability': {'id': self.identifier, 'severity': 'High'}}]}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / (self.identifier + '.json')
            path.write_bytes(self.data)
            self.assertEqual(module.verify(inputs, directory, raw)['records'], 1)
            original = copy.deepcopy(inputs)
            inputs['rows'] = []
            with self.assertRaisesRegex(ValueError, 'Missing, duplicate'):
                module.verify(inputs, directory, raw)
            original['rows'].append(self.row)
            with self.assertRaisesRegex(ValueError, 'Missing, duplicate'):
                module.verify(original, directory, raw)


if __name__ == '__main__':
    unittest.main()
