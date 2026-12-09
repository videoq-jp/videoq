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
RUN = 48172494459
HEAD = '164d34a2850a8b9fd6cbc04a7e1941c310c540b7'
SOURCE = '571d9c1214b769a2785e1849f6b0d333c50cbcd6'
ATTEMPT = 1
CANDIDATES = {'amd64': {'artifact': 16223671138,
           'archiveDigest': 'sha256:37170ed96a2bcc1384a5388804716d5e6aeb7be16dda8f3e80d6113c0dca4669',
           'manifest': 'sha256:c9ef2adfd412d79efeb4727437be50ee0811fb24552ae45114ef29f449782ab8',
           'upstream': 'ghcr.io/ggml-org/whisper.cpp@sha256:0b39b82d8febd2708a5abd2e3d8d373620604d558922f2cf921b7f4c365e6c73',
           'evidenceHashes': {'identity.json': 'abde3e998c0b84da8b0ba13bdf60631158f4ff74541fae452fbbe9d72dad4c53',
                              'runtime-receipt.json': '080b115cdc02e5bc5ee6556ec370a5e763c11b9d427a908bb4e6b2e8986d7519',
                              'security.json.syft.json': '588688d0c7ee43b3129817ba69bb2933a5f7d893479dfdbad08d0996e26b10f7',
                              'security.json.grype.json': 'e30826201ac895b7522c3558754298c005a09227b6e1876062622f44c03c263e'}},
 'arm64': {'artifact': 16222218787,
           'archiveDigest': 'sha256:ad0be7cf2b7838e61b242a7e715a7e422759a69f1b239d1e6b6a940f53cf888e',
           'manifest': 'sha256:3ebe77bebd847a344a4582fd9864546aa0dd6839ac3b4e3272e8c3d8d236ccfe',
           'upstream': 'ghcr.io/ggml-org/whisper.cpp@sha256:f0fed3d3d54565cb37d2995fcaa28ca09a5c9f3ffb7fada2d790099af2bfeee0',
           'evidenceHashes': {'identity.json': '836c65e8def3a21ff6c65f053efb156673c675c8fc94b410ca3636df991b8cbd',
                              'runtime-receipt.json': '162549cf5efe8b4f531e0df74db022e71faefc422aa7e245da9574f763a14a39',
                              'security.json.syft.json': '2f05fdf5e3e41454ea7a1784a4d92c1acc2aebda4635a3f8c8acc47d53eb9e59',
                              'security.json.grype.json': '0b442d8192621104624286a8329a6e5abc493c8540dbc9ba12cb43a1523d8e64'}}}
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
