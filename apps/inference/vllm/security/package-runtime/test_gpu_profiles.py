import json
from pathlib import Path
import shutil
import tempfile
import unittest

from gpu_profiles import PLAN, ROOT, compile_profiles

FIXTURE_CANDIDATE = 'ghcr.io/videoq-jp/videoq-vllm-package-candidate@sha256:' + 'a' * 64


class GpuProfileCompilerTests(unittest.TestCase):
    def test_both_profiles_preserve_all_models_and_only_change_host(self):
        profiles, receipt = compile_profiles(ROOT, FIXTURE_CANDIDATE)
        plan = json.loads((ROOT / PLAN).read_text())
        self.assertEqual(profiles['baseline']['models'], profiles['candidate']['models'])
        self.assertEqual(set(profiles['baseline']['models']), {'chat', 'embedding', 'whisper'})
        for role, original in plan['renderedModels'].items():
            expected = json.loads(json.dumps(original))
            expected['args'][expected['args'].index('--host') + 1] = '127.0.0.1'
            self.assertEqual(profiles['baseline']['models'][role], expected)
        self.assertEqual(receipt['status'], 'profiles-generated-not-executed')
        for field in ['executableHarnessProfile', 'candidateSignatureVerified', 'imageBindingVerified',
                      'hardwareVerified', 'strictProbeVerified', 'realModelChecksVerified']:
            self.assertIs(receipt[field], False)

    def test_mutable_unowned_and_missing_image_identity_is_refused(self):
        for candidate in ['', 'ghcr.io/videoq-jp/videoq-vllm-package-candidate:latest',
                          'ghcr.io/other/image@sha256:' + 'a' * 64,
                          FIXTURE_CANDIDATE + '\n']:
            with self.subTest(candidate=candidate), self.assertRaises(ValueError):
                compile_profiles(ROOT, candidate)

    def test_source_or_plan_tampering_is_refused_before_export(self):
        plan = json.loads((ROOT / PLAN).read_text())
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for name in [str(PLAN), *plan['sourceSha256']]:
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / name, target)
            compile_profiles(root, FIXTURE_CANDIDATE)
            target = root / '.github/scripts/vllm-model-smoke.py'
            target.write_text(target.read_text() + '\n# changed\n')
            with self.assertRaisesRegex(ValueError, 'Source differs'):
                compile_profiles(root, FIXTURE_CANDIDATE)
            shutil.copyfile(ROOT / '.github/scripts/vllm-model-smoke.py', target)
            (root / PLAN).write_text(json.dumps({**plan, 'renderedModels': {}}))
            with self.assertRaisesRegex(ValueError, 'plan changed'):
                compile_profiles(root, FIXTURE_CANDIDATE)


if __name__ == '__main__':
    unittest.main()
