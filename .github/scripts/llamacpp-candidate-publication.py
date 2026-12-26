"""Fixed-scope, fixed-run llama.cpp publication authorization; never executes candidate code."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess

REPOSITORY = 'videoq-jp/videoq'
PACKAGE = 'ghcr.io/videoq-jp/videoq-llamacpp-candidate'
RUN = 51940992085
HEAD = '3084f96cffb7a94380d0bc7c8bf5e818d3f29aee'
SOURCE = '6702edf50383b00987aa056468110d9b2515cffd'
UPSTREAM_REVISION = '8e23278c7c36f4429fb237467d50e2935a91e655'
ATTEMPT = 1
EVIDENCE = ['identity.json', 'candidate-receipt.json', 'runtime/receipt.json', 'security.json.syft.json', 'security.json.grype.json']
CANDIDATES = {'amd64': {'artifact': 17908389698,
           'archiveDigest': 'sha256:17bc4fa724a0b890f0350a69c9aa20b3360c7ff2389bc8afe1d1fa4bcc17a68d',
           'manifest': 'sha256:5a3de57ea6e4462335695bfe47faacc7ee3df0154b13306748c78a3b3f9520d0',
           'upstream': 'ghcr.io/ggml-org/llama.cpp@sha256:181ebfa64413d71bb941175b0691dec12fb32021b5be77cb8ab6a54c38a5c4ca',
           'evidenceHashes': {'identity.json': 'f56f6385037d146cc393e1a6e85e0eb355bb6ab0e6ebc67a89adad602f04c8b1',
                              'candidate-receipt.json': 'f13b73dab257c5dd23f39289a2c0b8e66ae5830e86365c6b342fddb334687935',
                              'runtime/receipt.json': 'c25517bc2a73b27d9933f045b97d95cb13bb58dc4ba56b281105f475953a027d',
                              'security.json.syft.json': '02703cd4353d17c9991e8b7257316333a171fe90b340c482b31f3e93f688a3f1',
                              'security.json.grype.json': '78b81771904fba60d7abd4f0e642aa2fb9f3c6eefde78399ac04cb90d5d52cc5'}},
 'arm64': {'artifact': 17909302103,
           'archiveDigest': 'sha256:d8233ff4d4b62f494b5f859936d6347d9bdb186878bf99d75f230c92a5eefb3f',
           'manifest': 'sha256:c7255d1f86ac9fa869a0bf21eb4c8fd904554c64d6b748ebc97c7bcf4baf0ec9',
           'upstream': 'ghcr.io/ggml-org/llama.cpp@sha256:7a95296c159e6352d46a8d138dc40625d017e42289500abcb33356e1ada7a23c',
           'evidenceHashes': {'identity.json': '6356fbed48b925f5020d469604341c086f229a9322c038a9abc1bff23fdfb2f4',
                              'candidate-receipt.json': '7e0e36a39b306731c960e0e945ebedb9a72c9386df01a82f5b9ed3a683aed81b',
                              'runtime/receipt.json': '1b235b529ab123401fd5abc77468c8f0f4674dd027fdf0f8f80bece241956c13',
                              'security.json.syft.json': 'e549f97ec7993b80b169411f34b4fb10652c44bcaab1f40fb18d1e6f83901e92',
                              'security.json.grype.json': '391d323f8913e58458cd46027a41d45e37a4a42bc5e126e9629ec2d60525b3a8'}}}
spec = importlib.util.spec_from_file_location('oci_identity', Path(__file__).with_name('whisper-candidate-artifact.py'))
oci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(oci)


def validate_run(run, jobs, artifacts):
    if (run.get('id'), run.get('head_sha'), run.get('run_attempt'), run.get('status'), run.get('conclusion'), run.get('event'), run.get('path'), run.get('head_repository', {}).get('full_name')) != (
            RUN, HEAD, ATTEMPT, 'completed', 'success', 'pull_request', '.github/workflows/llamacpp-runtime-candidate.yml', REPOSITORY):
        raise ValueError('Native workflow provenance is not the reviewed successful attempt')
    expected = {'Native runtime amd64', 'Native runtime arm64'}
    native = [job for job in jobs if job.get('name') in expected]
    if len(native) != 2 or {job['name'] for job in native} != expected:
        raise ValueError('Missing or duplicate native jobs')
    for job in native:
        if job.get('status') != 'completed' or job.get('conclusion') != 'success' or job.get('run_attempt') != ATTEMPT:
            raise ValueError('Native job failed, skipped or belongs to another attempt')
        for name in ['Build one native image with loaded and immutable OCI exports', 'Verify exact upstream /app bytes, minimal inventory and loader closure', 'Verify chart arguments with native chat, SSE and embeddings', 'Scan the full exact candidate including unfixed vulnerabilities']:
            steps = [step for step in job.get('steps', []) if step.get('name') == name]
            if len(steps) != 1 or steps[0].get('conclusion') != 'success':
                raise ValueError('Required native gate failed or was skipped')
    for arch, candidate in CANDIDATES.items():
        selected = [artifact for artifact in artifacts if artifact.get('id') == candidate['artifact']]
        if len(selected) != 1:
            raise ValueError('Missing exact reviewed artifact')
        artifact = selected[0]
        if artifact.get('expired') is not False or artifact.get('digest') != candidate['archiveDigest'] or artifact.get('name') != f'llamacpp-runtime-image-{arch}-{SOURCE}-{ATTEMPT}':
            raise ValueError('Artifact name, archive digest or expiration changed')
    return [{'arch': arch, **candidate} for arch, candidate in CANDIDATES.items()]


def read_file(root, name):
    path = root / name
    if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root.resolve()) or path.stat().st_size > 64 * 1024**2:
        raise ValueError('Missing, external or oversized publication evidence')
    return path.read_bytes()


def validate_artifact(directory, arch):
    root = Path(directory)
    candidate = CANDIDATES[arch]
    for name, digest in candidate['evidenceHashes'].items():
        if hashlib.sha256(read_file(root, name)).hexdigest() != digest:
            raise ValueError('Publication evidence differs from reviewed native report')
    if read_file(root, 'source.txt').decode().strip() != SOURCE or read_file(root, 'upstream.txt').decode().strip() != candidate['upstream']:
        raise ValueError('Source or upstream provenance mismatch')
    identity = json.loads(read_file(root, 'identity.json'))
    loaded = {'Id': identity['configDigest'], 'Architecture': arch, 'Os': 'linux', 'RootFS': {'Layers': identity['rootfsDiffIds']}}
    verified = oci.verify(root / 'image', architecture=arch, loaded=loaded)
    if identity != verified or verified['manifestDigest'] != candidate['manifest']:
        raise ValueError('Artifact differs from reviewed OCI manifest')
    config = json.loads((root / 'image/blobs/sha256' / verified['configDigest'][7:]).read_bytes())
    labels = config.get('config', {}).get('Labels', {})
    if labels.get('org.opencontainers.image.revision') != SOURCE or labels.get('io.videoq.llamacpp.upstream.image') != candidate['upstream'] or labels.get('io.videoq.llamacpp.upstream.revision') != UPSTREAM_REVISION:
        raise ValueError('Image labels differ from reviewed source/upstream')
    receipt = json.loads(read_file(root, 'candidate-receipt.json'))
    if receipt.get('architecture') != arch or receipt.get('candidateConfigDigest') != verified['configDigest'] or receipt.get('upstreamImage') != candidate['upstream'] or receipt.get('upstreamRevision') != UPSTREAM_REVISION or receipt.get('noShellOrPackageManager') is not True:
        raise ValueError('Candidate provenance receipt does not cover the reviewed artifact')
    if not receipt.get('exactUpstreamAppHashes') or not all(re.fullmatch('[a-f0-9]{64}', value) or value.startswith('symlink:') for value in receipt['exactUpstreamAppHashes'].values()):
        raise ValueError('Missing exact /app provenance')
    runtime = json.loads(read_file(root, 'runtime/receipt.json'))
    if runtime.get('architecture') != arch or runtime.get('nativeArchitecture') != arch or runtime.get('candidate') is not True or runtime.get('candidateConfigDigest') != verified['configDigest'] or runtime.get('upstreamImage') != candidate['upstream'] or sorted(runtime.get('servers', {})) != ['chat', 'embedding']:
        raise ValueError('Runtime proof does not cover the reviewed artifact')
    chat, embedding = runtime['servers']['chat'].get('chat', {}), runtime['servers']['embedding'].get('embedding', {})
    if '確認完了' not in chat.get('answer', '') or chat.get('streamDone') is not True or embedding.get('dimensions') != [1536, 1536] or embedding.get('vectorsDiffer') is not True:
        raise ValueError('Native chat or embedding proof missing')
    syft = json.loads(read_file(root, 'security.json.syft.json'))
    grype = json.loads(read_file(root, 'security.json.grype.json'))
    if syft.get('source', {}).get('metadata', {}).get('imageID') != verified['configDigest'] or grype.get('source', {}).get('target', {}).get('imageID') != verified['configDigest']:
        raise ValueError('Security inventory does not cover the reviewed artifact')
    if grype.get('descriptor', {}).get('db', {}).get('status', {}).get('valid') is not True or grype.get('ignoredMatches'):
        raise ValueError('Security database invalid or findings suppressed')
    if not isinstance(grype.get('matches'), list):
        raise ValueError('Security findings missing')
    if any(match.get('vulnerability', {}).get('severity', 'Unknown').upper() in ['HIGH', 'CRITICAL', 'UNKNOWN'] for match in grype.get('matches', [])):
        raise ValueError('Blocking vulnerability in candidate')
    return {**verified, 'repository': PACKAGE, 'source': SOURCE, 'sourceRun': RUN, 'sourceAttempt': ATTEMPT,
            'artifactId': candidate['artifact'], 'runtimeAndStrictScanBound': True, 'upstream': candidate['upstream'],
            'reference': PACKAGE + '@' + verified['manifestDigest']}


def github(path):
    return json.loads(subprocess.check_output(['gh', 'api', 'repos/' + REPOSITORY + '/' + path], text=True))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--run', action='store_true')
    parser.add_argument('--directory', type=Path)
    parser.add_argument('--architecture', choices=['amd64', 'arm64'])
    args = parser.parse_args()
    if args.run:
        run = github(f'actions/runs/{RUN}')
        jobs = github(f'actions/runs/{RUN}/attempts/{ATTEMPT}/jobs?per_page=100')['jobs']
        artifacts = github(f'actions/runs/{RUN}/artifacts?per_page=100')['artifacts']
        print(json.dumps(validate_run(run, jobs, artifacts)))
    elif args.directory and args.architecture:
        print(json.dumps(validate_artifact(args.directory, args.architecture), indent=2))
    else:
        parser.error('Require --run or artifact directory and architecture')
