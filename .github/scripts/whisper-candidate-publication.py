"""Fixed-scope, fixed-run publication authorization; never executes candidate code."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess

REPOSITORY = 'videoq-jp/videoq'
PACKAGE = 'ghcr.io/videoq-jp/videoq-whispercpp-candidate'
RUN = 51933400842
HEAD = 'df9b1901690341cf013acac910e96a8810a878a7'
SOURCE = '7fb63508f6fb2db51f927b91e41b003302673b59'
ATTEMPT = 1
CANDIDATES = {'amd64': {'artifact': 17906371847,
           'archiveDigest': 'sha256:f6d450ca7f8487953306f048b852e5a4ba9ad2df54d0b8660902b6eefc7befe1',
           'manifest': 'sha256:eda2dea40980ce3e851e464e0f55861a23f4f61c7ab9fb8858b7fcef9f276786',
           'upstream': 'ghcr.io/ggml-org/whisper.cpp@sha256:0b39b82d8febd2708a5abd2e3d8d373620604d558922f2cf921b7f4c365e6c73',
           'evidenceHashes': {'identity.json': 'c73b5b1901716ec96c017b1c4435212a8358ffc3b3ad4b76a504743044f19c7e',
                              'runtime-receipt.json': 'f8efe57344f4a91f4f4a41d052e38147ddc68f13184ee898e0218ffa8b683c86',
                              'security.json.syft.json': '6db951c50d42abc6ccb1ce41725affdbf626c1d09470b1324e0415043dee27cd',
                              'security.json.grype.json': 'f5d7e2f85d2d4384f5b23b3e7c38608712798dc9f6d21485be8edcfc3a78086e'}},
 'arm64': {'artifact': 17906875317,
           'archiveDigest': 'sha256:03fc9fc1b87b9bf02e1d1f6545df3a7acfca81465de3fb67ca4d5cedcd87a3a4',
           'manifest': 'sha256:04b23af1ce77895a5a1501af68d3df2b7d65511ea326e2ec3abf0c005e643c8a',
           'upstream': 'ghcr.io/ggml-org/whisper.cpp@sha256:f0fed3d3d54565cb37d2995fcaa28ca09a5c9f3ffb7fada2d790099af2bfeee0',
           'evidenceHashes': {'identity.json': '1e2d812ce367e8e012dc7d6792c234886e2b468e5e1f5dc4dcbf0dfc739e22b2',
                              'runtime-receipt.json': 'f26579382f59a47e779383b35423aea1acc1ba318a4787a54d8decec08b98195',
                              'security.json.syft.json': '4f068b6802ea1994b2c8c6ac49733e1c33805e2a9aa814d6effb6dfe397bbdb9',
                              'security.json.grype.json': '58b57fe713682d624235bd1d8cb3fb3b5542aabf5ad0f41348e2bc8e43d6f4b0'}}}
spec = importlib.util.spec_from_file_location('oci_identity', Path(__file__).with_name('whisper-candidate-artifact.py'))
oci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(oci)


def validate_run(run, jobs, artifacts):
    if (run.get('id'), run.get('head_sha'), run.get('run_attempt'), run.get('status'), run.get('conclusion'), run.get('event'), run.get('path'), run.get('head_repository', {}).get('full_name')) != (
            RUN, HEAD, ATTEMPT, 'completed', 'success', 'pull_request', '.github/workflows/whisper-runtime-candidate.yml', REPOSITORY):
        raise ValueError('Native workflow provenance is not the reviewed successful attempt')
    expected = {'Native runtime amd64', 'Native runtime arm64'}
    native = [job for job in jobs if job.get('name') in expected]
    if len(native) != 2 or {job['name'] for job in native} != expected:
        raise ValueError('Missing or duplicate native jobs')
    for job in native:
        if job.get('status') != 'completed' or job.get('conclusion') != 'success' or job.get('run_attempt') != ATTEMPT:
            raise ValueError('Native job failed, skipped or belongs to another attempt')
        for name in ['Build one native image with loaded and immutable OCI exports', 'Verify native ELF provenance and isolated non-root server health', 'Scan the full exact candidate including unfixed vulnerabilities']:
            steps = [step for step in job.get('steps', []) if step.get('name') == name]
            if len(steps) != 1 or steps[0].get('conclusion') != 'success':
                raise ValueError('Required native gate failed or was skipped')
    for arch, candidate in CANDIDATES.items():
        selected = [artifact for artifact in artifacts if artifact.get('id') == candidate['artifact']]
        if len(selected) != 1:
            raise ValueError('Missing exact reviewed artifact')
        artifact = selected[0]
        if artifact.get('expired') is not False or artifact.get('digest') != candidate['archiveDigest'] or artifact.get('name') != f'whisper-runtime-image-{arch}-{SOURCE}-{ATTEMPT}':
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
    if labels.get('org.opencontainers.image.revision') != SOURCE or labels.get('io.videoq.whisper.upstream.image') != candidate['upstream']:
        raise ValueError('Image labels differ from reviewed source/upstream')
    runtime = json.loads(read_file(root, 'runtime-receipt.json'))
    if runtime.get('architecture') != arch or runtime.get('candidateConfigDigest') != verified['configDigest'] or runtime.get('upstreamImage') != candidate['upstream'] or runtime.get('nonRootReadOnlyNoEgressServerHealth') is not True or runtime.get('syntheticWavInference') is not True:
        raise ValueError('Runtime smoke does not cover the reviewed artifact')
    if not runtime.get('exactUpstreamElfHashes') or not all(re.fullmatch('[a-f0-9]{64}', digest) for digest in runtime['exactUpstreamElfHashes'].values()):
        raise ValueError('Missing exact ELF provenance')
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
            'artifactId': candidate['artifact'], 'runtimeAndStrictScanBound': True,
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
