"""Compile pinned baseline/candidate model settings; never start GPU resources.

Generated profiles are inputs to the controller, not evidence that its outer
OCI, filesystem, privilege or hardware requirements have been satisfied.
"""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[5]
PLAN = Path('apps/inference/vllm/security/package-runtime/provenance/gpu-acceptance-plan.json')
PLAN_SHA256 = '20f110428dc9514fd4c40f1f3783b00246b6464b1011c0b5960c316a32a19b4e'
CANDIDATE = re.compile(r'ghcr\.io/videoq-jp/videoq-vllm-package-candidate@sha256:[a-f0-9]{64}')
ROLES = ('chat', 'embedding', 'whisper')


def compile_profiles(root, candidate):
    root = root.resolve(strict=True)
    raw = (root / PLAN).read_bytes()
    if hashlib.sha256(raw).hexdigest() != PLAN_SHA256:
        raise ValueError('GPU plan changed; review and repin it before generating settings')
    plan = json.loads(raw)
    if not CANDIDATE.fullmatch(candidate):
        raise ValueError('Require an immutable digest in the dedicated candidate repository')
    if candidate == plan['baselineImage']:
        raise ValueError('Candidate cannot be the baseline')
    if set(plan['renderedModels']) != set(ROLES):
        raise ValueError('All three canonical real-model roles are required')
    if len(plan['sourceSha256']) != 13:
        raise ValueError('Incomplete reviewed source inventory')
    checked = {}
    for name, expected in plan['sourceSha256'].items():
        path = root / name
        if not path.resolve(strict=True).is_relative_to(root) or path.is_symlink():
            raise ValueError('Source path escapes the checkout: ' + name)
        actual = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual != expected:
            raise ValueError('Source differs from the reviewed GPU plan: ' + name)
        checked[name] = actual
    models = copy.deepcopy(plan['renderedModels'])
    for role in ROLES:
        model = models[role]
        args = model['args']
        if (args.count('--host') != 1 or args.count('--port') != 1
                or args[0] != '/models/' + model['revision']
                or not model['modelMountReadOnly']):
            raise ValueError('Unreviewed model settings: ' + role)
        # The only change to production model arguments is loopback binding.
        args[args.index('--host') + 1] = '127.0.0.1'
    profiles = {
        'baseline': {'image': plan['baselineImage'], 'models': models},
        'candidate': {'image': candidate, 'models': copy.deepcopy(models)},
    }
    receipt = {
        'schemaVersion': 1, 'status': 'profiles-generated-not-executed',
        'planSha256': PLAN_SHA256, 'sourceSha256': checked, 'roles': list(ROLES),
        'candidateImage': candidate, 'baselineImage': plan['baselineImage'],
        'executableHarnessProfile': False, 'candidateSignatureVerified': False,
        'imageBindingVerified': False, 'hardwareVerified': False,
        'strictProbeVerified': False, 'realModelChecksVerified': False,
        'requiredBeforeRun': plan['harness']['requiredBeforeRun'],
        'limitations': plan['harness']['existingLimitations'],
        'scope': plan['scope'],
    }
    return profiles, receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--candidate-image', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    try:
        profiles, receipt = compile_profiles(args.root, args.candidate_image)
        if not args.output.is_absolute():
            raise ValueError('Use an absolute output directory')
        # Refuse reuse, including symlinks. Nothing is written until validation
        # completes; the last receipt marks a complete settings export only.
        args.output.mkdir(exist_ok=False)
        for name, profile in profiles.items():
            (args.output / (name + '.json')).write_text(json.dumps(profile, indent=2) + '\n')
        (args.output / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
        print(json.dumps({'output': str(args.output), 'status': receipt['status']}))
        return 0
    except (ValueError, OSError) as error:
        print(json.dumps({'status': 'refused', 'reason': str(error)}))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
