"""CI-only Docker Hub cache routing; production pins and references stay intact."""
import json
import hashlib
import os
import re
import subprocess

CACHE_HOST = 'mirror.gcr.io'
CACHE_HOSTS_DIRECTORY = '/etc/rancher/k3s/videoq-test-hosts'


def cache_enabled():
    value = os.environ.get('VIDEOQ_TEST_DOCKER_HUB_CACHE', '0')
    if value not in ('0', '1'):
        raise ValueError('VIDEOQ_TEST_DOCKER_HUB_CACHE must be 0 or 1')
    return value == '1'


def acquisition_reference(image):
    """Change only the transport host, never the repository, digest or platform."""
    if not cache_enabled():
        return image
    if not re.fullmatch(r'(?:docker.io/)?[a-z0-9][a-z0-9._/-]*@sha256:[0-9a-f]{64}', image):
        raise ValueError('CI cache requires a digest-pinned Docker Hub reference')
    path = image.removeprefix('docker.io/')
    first = path.split('/')[0]
    if '/' in path and ('.' in first or ':' in first or first == 'localhost'):
        raise ValueError('CI cache accepts Docker Hub references only')
    if '/' not in path.split('@')[0]:
        path = 'library/' + path
    return CACHE_HOST + '/' + path


def configure_node_cache(config):
    if not cache_enabled():
        return
    directory = config / 'videoq-test-hosts' / 'docker.io'
    directory.mkdir(parents=True)
    # ctr does not read the CRI registries.yaml. An explicit hosts directory
    # routes the unchanged production bootstrap reference to the same cache.
    (directory / 'hosts.toml').write_text('server = "https://' + CACHE_HOST + '"\n')


def bootstrap_pull_arguments(arguments):
    if not cache_enabled():
        return list(arguments)
    if arguments[:3] != ['ctr', 'images', 'pull']:
        raise ValueError('Expected production ctr image pull arguments')
    return arguments[:3] + ['--hosts-dir', CACHE_HOSTS_DIRECTORY] + arguments[3:]


def run_captured(run, args, **kwargs):
    """Expose bounded diagnostics without argv, stdin, credentials or signed URLs."""
    try:
        return run(args, **kwargs).stdout.strip()
    except subprocess.CalledProcessError as error:
        def sanitized(value):
            value = re.sub(r'(https?://[^\s?]+)\?[^\s]+', r'\1?[redacted]', value or '')
            return '\n'.join(line for line in value.splitlines() if not any(word in line.lower() for word in
                             ('authorization', 'bearer ', 'password', 'access_token', 'refresh_token',
                              '"token"', 'kubeconfig', 'secret')))[-6000:]
        print('INTEGRATION_COMMAND_FAILURE ' + json.dumps({'returncode': error.returncode,
              'stderr': sanitized(error.stderr), 'stdout': sanitized(error.stdout)}), flush=True)
        fallback = quota_origin_arguments(args, error)
        if fallback is not None:
            origins = [(a, re.fullmatch(r'docker\.io/(library/registry|rancher/k3s)@sha256:([0-9a-f]{64})', a))
                       for a in fallback if isinstance(a, str)]
            origins = [(a, match) for a, match in origins if match is not None]
            if len(origins) != 1:
                raise ValueError('Ambiguous origin fixture reference')
            image, binding = origins[0]
            # Read raw manifest bytes, not a reformatted JSON representation.
            manifest = run(['docker', 'buildx', 'imagetools', 'inspect', image, '--raw'],
                           check=True, capture_output=True, timeout=60).stdout
            if not isinstance(manifest, bytes) or hashlib.sha256(manifest).hexdigest() != binding[2]:
                raise ValueError('Origin manifest does not match the failed mirror digest')
            print('INTEGRATION_QUOTA_ORIGIN_FALLBACK ' + json.dumps({'mirror': CACHE_HOST + '/' + binding[1] + '@sha256:' + binding[2],
                  'origin': image, 'manifestSha256': hashlib.sha256(manifest).hexdigest(), 'limit': 1}), flush=True)
            # One attempt only; an origin failure propagates without another fallback.
            return run(fallback, **kwargs).stdout.strip()
        raise


def quota_origin_arguments(args, error):
    """Only a pre-start Docker cache pull quota failure may use its origin."""
    if not cache_enabled() or list(args[:2]) != ['docker', 'run'] or error.returncode != 125 or list(error.cmd) != list(args):
        return None
    stderr = error.stderr or ''
    if not isinstance(stderr, str) or 'toomanyrequests' not in stderr.lower() or 'Quota exceeded' not in stderr:
        return None
    if any(word in stderr.lower() for word in ('unauthorized', 'authentication', 'denied', 'digest mismatch')):
        return None
    matches = [(i, a) for i, a in enumerate(args) if isinstance(a, str) and a.startswith(CACHE_HOST + '/')]
    if len(matches) != 1:
        return None
    index, mirror = matches[0]
    # Restrict this recovery to the two existing acceptance bootstrap fixtures.
    binding = re.fullmatch(r'mirror\.gcr\.io/(library/registry|rancher/k3s)@sha256:([0-9a-f]{64})', mirror)
    if binding is None:
        return None
    if "Unable to find image '" + mirror + "' locally" not in stderr:
        return None
    origin = 'docker.io/' + binding[1] + '@sha256:' + binding[2]
    if acquisition_reference(origin) != mirror:
        raise ValueError('Origin is not bound to the original cache reference')
    result = list(args)
    result[index] = origin
    return result
