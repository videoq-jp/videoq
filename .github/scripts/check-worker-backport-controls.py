#!/usr/bin/env python3
"""Reject real unpatched-image mutations, then prove clean-image recovery."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import tempfile
import uuid

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('worker_runtime', Path(__file__).with_name('verify-worker-runtime.py'))
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)
MODULE = '/var/lang/lib/python3.14/lib-dynload/_hashlib.cpython-314-aarch64-linux-gnu.so'
RECEIPT = '/opt/videoq-runtime/hashlib-backport/receipt.json'


def check(image, directory):
    if not re.fullmatch(r'[a-z0-9][a-z0-9./:_-]*', image):
        raise ValueError('Expected a local candidate image')
    bases = re.findall(r'^FROM (public\.ecr\.aws/lambda/python:[^\s]+@sha256:[a-f0-9]{64}) AS lambda-base$',
                       (ROOT / 'apps/worker/Dockerfile').read_text(), re.MULTILINE)
    if len(bases) != 1:
        raise ValueError('Missing exact original Lambda base for the negative control')
    if directory.exists() and any(directory.iterdir()):
        raise ValueError('Use a new empty directory; stale control reports are not accepted')
    directory.mkdir(parents=True, exist_ok=True)
    prefix = 'videoq-worker-backport-control-' + uuid.uuid4().hex
    built = []
    results = []
    baseline = runtime.verify_local(image)
    try:
        with tempfile.TemporaryDirectory(prefix='videoq-backport-controls-') as temporary:
            context = Path(temporary)
            original = prefix + ':original-binary'
            recipes = [
                ('original-binary', f'FROM {bases[0]} AS original\nFROM {image}\nCOPY --from=original {MODULE} {MODULE}\n',
                 'Loaded hashlib binary differs from backport receipt'),
                ('forged-receipt', f'FROM {original}\nRUN python -c \'import hashlib,json,pathlib,_hashlib; p=pathlib.Path("{RECEIPT}"); r=json.loads(p.read_text()); r["moduleSha256"]=hashlib.sha256(pathlib.Path(_hashlib.__file__).read_bytes()).hexdigest(); p.write_text(json.dumps(r))\'\n',
                 'Upstream hashlib security semantics are not fixed'),
                ('missing-receipt', f'FROM {image}\nRUN rm {RECEIPT}\n', "No such file or directory: '" + RECEIPT + "'"),
            ]
            for name, recipe, reason in recipes:
                tag = prefix + ':' + name
                dockerfile = context / 'Dockerfile'
                dockerfile.write_text(recipe)
                built.append(tag)
                build = subprocess.run(['docker', 'build', '--platform', 'linux/arm64', '--network', 'none',
                                        '--label', 'videoq.task=worker-backport-control', '-t', tag,
                                        '-f', str(dockerfile), str(context)],
                                       capture_output=True, text=True, timeout=300)
                (directory / (name + '-build.log')).write_text(build.stdout + build.stderr)
                if build.returncode:
                    raise RuntimeError('Negative-control setup failed: ' + name)
                try:
                    runtime.verify_local(tag)
                except subprocess.CalledProcessError as error:
                    (directory / (name + '.log')).write_text(error.stdout + error.stderr)
                    if error.returncode != 1 or reason not in error.stderr:
                        raise RuntimeError('Wrong negative-control failure: ' + name) from error
                    results.append({'case': name, 'detected': True, 'reason': reason, 'exitCode': error.returncode})
                else:
                    raise RuntimeError('Unpatched image mutation escaped: ' + name)
        recovery = runtime.verify_local(image)
        if recovery != baseline:
            raise RuntimeError('Clean candidate changed during the negative controls')
        report = {'baseline': baseline, 'results': results, 'recovery': recovery}
        (directory / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
        return report
    finally:
        # Only remove tags allocated by this invocation; never prune shared data.
        for tag in reversed(built):
            subprocess.run(['docker', 'image', 'rm', '--no-prune', tag], capture_output=True, timeout=60)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--image', required=True)
    parser.add_argument('--directory', type=Path, required=True)
    args = parser.parse_args()
    check(args.image, args.directory)
