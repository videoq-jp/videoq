"""Failure controls for the Lambda SQLite replacement boundary."""
from pathlib import Path
import tempfile
import unittest

from verify_lambda_sqlite import NAMES, require_fixed_version, validate_bundle


class SqliteReplacementBoundary(unittest.TestCase):
    def test_old_and_unreviewed_package_lines_are_rejected(self):
        for version in ['3.40.0-1.amzn2023.0.8', '3.40.0-1.amzn2023.0.9',
                        '3.41.0-1.amzn2023.0.10', '3.40.0-1.amzn2023.0.10-tampered', '']:
            with self.subTest(version=version), self.assertRaises(ValueError):
                require_fixed_version(version)
        require_fixed_version('3.40.0-1.amzn2023.0.10')
        require_fixed_version('3.40.0-1.amzn2023.0.11')

    def test_bundle_rejects_missing_extra_and_escaping_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            runtime = root / 'runtime'
            runtime.mkdir()
            system = root / 'patched'
            system.write_bytes(b'verified RPM payload')
            payload = runtime / NAMES[-1]
            payload.write_bytes(b'original bundle')
            for name in NAMES[:-1]:
                (runtime / name).symlink_to(payload.name)
            validate_bundle(runtime, system)
            for name in NAMES:
                (runtime / name).unlink()
                (runtime / name).symlink_to(system)
            validate_bundle(runtime, system)
            extra = runtime / 'libsqlite3.so.unreviewed'
            extra.write_bytes(b'extra')
            with self.assertRaises(ValueError):
                validate_bundle(runtime, system)
            extra.unlink()
            (runtime / NAMES[0]).unlink()
            with self.assertRaises(ValueError):
                validate_bundle(runtime, system)
            other = root / 'unreviewed'
            other.write_bytes(b'not the RPM')
            (runtime / NAMES[0]).symlink_to(other)
            with self.assertRaises(ValueError):
                validate_bundle(runtime, system)


if __name__ == '__main__':
    unittest.main()
