import importlib.util
from pathlib import Path
import sys
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
spec = importlib.util.spec_from_file_location('candidate_header_package', HERE / 'verify_header_package.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
sys.path.pop(0)


class HeaderPackageControls(unittest.TestCase):
    def setUp(self):
        self.file = {'path': '/usr/include/linux/bpf.h', 'kind': 'header', 'mode': 0o644,
                     'uid': 0, 'gid': 0, 'size': 10, 'sha256': 'a' * 64, 'md5': 'b' * 32}
        self.pin = {'package': 'linux-libc-dev', 'version': '6.8.0-151.151', 'architecture': 'amd64', 'files': [self.file]}
        self.package = {'type': 'deb', 'name': self.pin['package'], 'version': self.pin['version'],
                        'purl': 'pkg:deb/ubuntu/linux-libc-dev@6.8.0-151.151?arch=amd64',
                        'metadata': {'architecture': 'amd64', 'files': [{'path': self.file['path'], 'digest': {'algorithm': 'md5', 'value': self.file['md5']}}]}}
        self.sbom = {'artifacts': [self.package]}
        self.files = {self.file['path']: {'type': 'file', **{k: self.file[k] for k in ['sha256', 'mode', 'uid', 'gid', 'size']}}}

    def check(self):
        return module.verify_package_files(self.pin, self.sbom, self.files)

    def test_changed_bytes_are_rejected_and_recovery_passes(self):
        self.assertEqual(self.check()['headers'], 1)
        self.files[self.file['path']]['sha256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'bytes or metadata differ'):
            self.check()
        self.files[self.file['path']]['sha256'] = self.file['sha256']
        self.assertEqual(self.check()['headers'], 1)

    def test_catalog_missing_extra_or_duplicate_payload_fails(self):
        for entries in [[], self.package['metadata']['files'] * 2,
                        self.package['metadata']['files'] + [{'path': '/usr/bin/extra'}]]:
            original = self.package['metadata']['files']
            self.package['metadata']['files'] = entries
            with self.assertRaisesRegex(ValueError, 'file inventory changed'):
                self.check()
            self.package['metadata']['files'] = original

    def test_symlink_and_executable_header_fail(self):
        self.files[self.file['path']]['type'] = 'symlink'
        with self.assertRaisesRegex(ValueError, 'bytes or metadata differ'):
            self.check()
        self.files[self.file['path']]['type'] = 'file'
        self.file['mode'] = self.files[self.file['path']]['mode'] = 0o755
        with self.assertRaisesRegex(ValueError, 'executable/special'):
            self.check()

    def test_version_architecture_and_catalog_checksum_must_match(self):
        self.package['version'] = 'old'
        with self.assertRaisesRegex(ValueError, 'version/architecture'):
            self.check()
        self.package['version'] = self.pin['version']
        self.package['metadata']['architecture'] = 'arm64'
        with self.assertRaisesRegex(ValueError, 'version/architecture'):
            self.check()
        self.package['metadata']['architecture'] = 'amd64'
        self.package['metadata']['files'][0]['digest']['value'] = '0' * 32
        with self.assertRaisesRegex(ValueError, 'checksum differs'):
            self.check()

    def test_kernel_module_even_as_symlink_and_kernel_package_fail(self):
        self.files['/opt/not-allowed.ko'] = {'type': 'symlink', 'target': '/elsewhere/module'}
        with self.assertRaisesRegex(ValueError, 'Kernel objects/packages'):
            self.check()
        del self.files['/opt/not-allowed.ko']
        self.sbom['artifacts'].append({'type': 'deb', 'name': 'linux-image-6.8.0'})
        with self.assertRaisesRegex(ValueError, 'Kernel objects/packages'):
            self.check()

    def test_internal_header_name_does_not_clear_affected_uapi(self):
        row = {'id': 'CVE-2026-0001', 'source': 'primary', 'sha256': 'c' * 64,
               'programFiles': ['include/linux/bpf.h']}
        self.assertEqual(len(module.primary_path_decisions([row])), 1)
        row['programFiles'] = ['include/uapi/linux/bpf.h']
        with self.assertRaisesRegex(ValueError, 'UAPI source requires'):
            module.primary_path_decisions([row])


if __name__ == '__main__':
    unittest.main()
