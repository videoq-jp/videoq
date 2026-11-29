"""CI-only Docker Hub cache routing; production pins and references stay intact."""
import json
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
        raise
