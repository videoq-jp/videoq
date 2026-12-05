"""Run pinned real models sequentially on one GPU, using the production clients.

For an isolated acceptance machine only. No public ports or model mocking.
Default setup runs in a child before serving as numeric UID/GID 10001, offline.
Prepared mode runs the controller itself unprivileged, verifies Linux mount and
process constraints, and never provisions models or changes their permissions.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid


ROLES = {'chat', 'embedding', 'whisper'}


def model_inventory(profile, model_root=Path('/models')):
    """Record prepared bytes; neither download weights nor qualify inference."""
    if set(profile['models']) != ROLES or model_root.is_symlink():
        raise ValueError('All three models and a real model root are required')
    root = model_root.resolve(strict=True)
    models = {}
    for role, model in profile['models'].items():
        revision, repository = model['revision'], model['repository']
        if not re.fullmatch(r'[a-f0-9]{40}', revision):
            raise ValueError('Immutable model revision required')
        directory = root / revision
        if directory.is_symlink() or not directory.is_dir():
            raise ValueError('Missing or symlinked model snapshot')
        marker = directory / '.videoq-model.json'
        if marker.is_symlink() or not marker.is_file():
            raise ValueError('Missing or symlinked provisioner receipt')
        receipt = json.loads(marker.read_text())
        if receipt['identity'] != {'repo': repository, 'revision': revision, 'file': '', 'sha256': ''}:
            raise ValueError('Prepared model identity differs from profile')
        files = receipt['files']
        if not files or 'config.json' not in files or not any(n.endswith('.safetensors') for n in files):
            raise ValueError('Incomplete prepared model snapshot')
        if any(p.is_symlink() for p in directory.rglob('*')):
            raise ValueError('Prepared model snapshot contains a symlink')
        actual_names = {str(p.relative_to(directory)) for p in directory.rglob('*')
                        if p.is_file() and '.cache' not in p.relative_to(directory).parts and p != marker}
        if actual_names != set(files):
            raise ValueError('Prepared model file inventory changed')
        hashes = {}
        for name, size in files.items():
            parts = name.split('/')
            if (not name or any(p in ('', '.', '..') for p in parts) or '\\' in name or '\x00' in name
                    or name.endswith(('.py', '.pkl', '.pickle', '.bin'))
                    or not isinstance(size, int) or isinstance(size, bool) or size < 0):
                raise ValueError('Unsafe prepared model file')
            path = directory / name
            if (any(directory.joinpath(*parts[:n]).is_symlink() for n in range(1, len(parts) + 1))
                    or not path.resolve(strict=True).is_relative_to(directory)
                    or not path.is_file() or path.stat().st_size != size):
                raise ValueError('Prepared model path or size changed')
            with path.open('rb') as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            hashes[name] = {'size': size, 'sha256': digest}
        models[role] = {'repository': repository, 'revision': revision,
                        'markerSha256': hashlib.sha256(marker.read_bytes()).hexdigest(), 'files': hashes}
    return {'schemaVersion': 1, 'status': 'model-inventory-prepared-not-gpu-qualification', 'models': models}


def serving_constraints(status, mountinfo, identity, paths):
    """Check Linux process/mount facts, independently of declared profile flags."""
    if any(identity[key] != 10001 for key in ('uid', 'euid', 'gid', 'egid')) or any(
            group != 10001 for group in identity['groups']):
        raise ValueError('Prepared serving requires UID/GID 10001 without other groups')
    fields = dict(line.split(':', 1) for line in status.splitlines() if ':' in line)
    if (any(int(fields.get(key, '-1').strip(), 16) != 0 for key in ('CapEff', 'CapPrm', 'CapBnd'))
            or fields.get('NoNewPrivs', '').strip() != '1' or fields.get('Seccomp', '').strip() != '2'):
        raise ValueError('Capability, no-new-privileges or seccomp constraint missing')
    mounts = {}
    for line in mountinfo.splitlines():
        before, separator, _ = line.partition(' - ')
        columns = before.split()
        if not separator or len(columns) < 6:
            raise ValueError('Invalid Linux mount evidence')
        target = re.sub(r'\\([0-7]{3})', lambda m: chr(int(m[1], 8)), columns[4])
        if not target.startswith('/') or target in mounts:
            raise ValueError('Ambiguous Linux mount evidence')
        mounts[target] = set(columns[5].split(','))
    for target, options in mounts.items():
        if (target == '/models' or target.startswith('/models/')) and ('ro' not in options or 'rw' in options):
            raise ValueError('Every model-cache submount must be read-only')
    for path in paths:
        matches = [target for target in mounts if path == target or path.startswith(target.rstrip('/') + '/')]
        if not matches:
            raise ValueError('Missing mount evidence')
        options = mounts[max(matches, key=len)]
        if 'ro' not in options or 'rw' in options:
            raise ValueError('Rootfs, inventory and every model file must be read-only')
    return {'uid': 10001, 'gid': 10001, 'capabilitiesEmpty': True, 'noNewPrivileges': True,
            'seccompFilterActive': True, 'readOnlyPathsChecked': len(paths),
            'scope': 'Current serving process and mounts only; no GPU or host-kernel clearance'}


def run(args):
    profile = json.loads(args.profile.read_text())
    report = {'status': 'running', 'image': profile['image'], 'controllerSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(), 'clientBundleSha256': hashlib.sha256(args.client.read_bytes()).hexdigest(), 'models': {}, 'scope': 'Sequential real inference on one GPU; production model arguments with host bound to loopback. Not a multi-node Kubernetes or capacity test.'}
    def save():
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    base_env = dict(os.environ, HOME='/tmp', PYTHONPATH='/opt/videoq-audio', VLLM_NO_USAGE_STATS='1', DO_NOT_TRACK='1',
                    VLLM_CONFIG_ROOT='/tmp/vllm', VLLM_CACHE_ROOT='/tmp/vllm-cache')
    save()
    prepared = getattr(args, 'prepared_model_inventory', None)
    roles = args.roles.split(',')
    try:
        if not roles or len(set(roles)) != len(roles) or not set(roles).issubset(ROLES):
            raise ValueError('Nonempty, unique known model roles are required')
        if prepared:
            if set(roles) != ROLES:
                raise ValueError('Prepared acceptance requires all three real-model roles')
            status, mounts = Path('/proc/self/status').read_text(), Path('/proc/self/mountinfo').read_text()
            identity = {'uid': os.getuid(), 'euid': os.geteuid(), 'gid': os.getgid(), 'egid': os.getegid(),
                        'groups': os.getgroups()}
            paths = ['/', '/models', str(prepared.resolve(strict=True))]
            serving_constraints(status, mounts, identity, paths)
            declared = json.loads(prepared.read_text())
            if declared != model_inventory(profile):
                raise ValueError('Prepared model bytes differ from staged inventory')
            for model in declared['models'].values():
                directory = '/models/' + model['revision']
                paths.extend([directory, directory + '/.videoq-model.json'])
                paths.extend(directory + '/' + name for name in model['files'])
            report['servingConstraints'] = serving_constraints(status, mounts, identity, paths)
            report['preparedModelInventorySha256'] = hashlib.sha256(prepared.read_bytes()).hexdigest()
    except Exception as error:
        report.update(status='failed', failedCheck='servingPreflight', errorType=type(error).__name__, error=str(error))
        save()
        return False
    process_identity = {} if prepared else {'user': 10001, 'group': 10001, 'extra_groups': []}
    for role in roles:
        model = profile['models'][role]
        record = {'repository': model['repository'], 'revision': model['revision'], 'status': 'running'}
        report['models'][role] = record
        started = time.monotonic()
        server = None
        try:
            if prepared:
                print(f'[{role}] Using verified prepared read-only model snapshot', flush=True)
                record['modelSetup'] = 'prepared-read-only'
            else:
                print(f'[{role}] Provisioning pinned model snapshot', flush=True)
                setup = subprocess.run(['python3', '/tmp/provision.py'], env=dict(base_env,
                    MODEL_REPO=model['repository'], MODEL_REVISION=model['revision'], MODEL_FILE='', MODEL_SHA256='',
                    MODEL_ROOT='/models', HF_HUB_OFFLINE='0', HOME='/tmp/provision-home',
                    HF_HOME='/tmp/provision-hf', XDG_CACHE_HOME='/tmp/provision-cache'), capture_output=True, text=True, timeout=900)
                if setup.returncode:
                    raise RuntimeError('Model setup failed: ' + setup.stderr[-5000:])
                directory = Path('/models') / model['revision']
                for path in directory.rglob('*'):
                    path.chmod(0o755 if path.is_dir() else 0o644)
                directory.chmod(0o755)
            model_env = dict(base_env, **model.get('env', {}))
            command = ['vllm', 'serve', *model['args']]
            host = command.index('--host')
            command[host + 1] = '127.0.0.1'
            port = command[command.index('--port') + 1]
            logpath = Path('/tmp') / f'{role}-server.log'
            with logpath.open('w') as log:
                server = subprocess.Popen(command, env=dict(model_env, HF_HUB_OFFLINE='1'), stdout=log, stderr=subprocess.STDOUT,
                    **process_identity, start_new_session=True)
            record['command'] = command
            record['runtimeEnv'] = model.get('env', {})
            print(f'[{role}] Starting unchanged upstream engine as UID 10001', flush=True)
            wait_started = time.monotonic()
            progress = wait_started
            while True:
                if server.poll() is not None:
                    raise RuntimeError(f'Engine exited before readiness: {server.returncode}')
                try:
                    with urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=3) as response:
                        if response.status == 200:
                            break
                except (urllib.error.URLError, TimeoutError):
                    pass
                if time.monotonic() - wait_started > 600:
                    raise TimeoutError('Engine did not become ready in 600 seconds')
                if time.monotonic() - progress >= 30:
                    print(f'[{role}] Waiting for model readiness ({int(time.monotonic() - wait_started)}s)', flush=True)
                    progress = time.monotonic()
                time.sleep(2)
            record['startupSeconds'] = time.monotonic() - wait_started
            print(f'[{role}] Model ready; invoking production contract', flush=True)
            if role in {'embedding', 'chat'}:
                result = subprocess.run([str(args.node), str(args.client), role], env=dict(base_env,
                    OPENAI_API_KEY='local-inference'), capture_output=True, text=True, timeout=600,
                    **process_identity)
                if result.returncode:
                    raise RuntimeError('Production client failed: ' + result.stderr[-6000:] + result.stdout[-1000:])
                record['client'] = json.loads(result.stdout.strip().splitlines()[-1])
            else:
                checksum = hashlib.sha256(args.fixture.read_bytes()).hexdigest()
                if checksum != '383c9ab832a5d546bebec1552a0c4e3d49bfd2155b468fa62c08d892a44553d4':
                    raise ValueError('Unexpected public Japanese FLEURS fixture')
                convert = 'import soundfile,soxr; x,sr=soundfile.read("/tmp/fleurs-ja-00.mp3"); soundfile.write("/tmp/fleurs-ja.wav",soxr.resample(x,sr,16000),16000,format="WAV")'
                subprocess.run(['python3', '-c', convert], env=base_env, **process_identity, check=True)
                boundary = uuid.uuid4().hex
                body = bytearray()
                for key, value in {'model': 'whisper-local', 'response_format': 'verbose_json', 'timestamp_granularities[]': 'segment', 'language': 'ja'}.items():
                    body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{key}"\r\n\r\n{value}\r\n'.encode())
                body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode())
                body.extend(Path('/tmp/fleurs-ja.wav').read_bytes())
                body.extend(f'\r\n--{boundary}--\r\n'.encode())
                request = urllib.request.Request(f'http://127.0.0.1:{port}/v1/audio/transcriptions', data=bytes(body), headers={'Content-Type': f'multipart/form-data; boundary={boundary}'})
                with urllib.request.urlopen(request, timeout=180) as response:
                    result = json.load(response)
                if 'インターネット' not in result.get('text', '') or not result.get('segments'):
                    raise ValueError('Whisper did not return the expected Japanese transcript and segments')
                record['client'] = {'status': 'passed', 'fixtureSha256': checksum, 'transcript': result}
            record['status'] = 'passed'
            print(f'[{role}] Passed', flush=True)
        except Exception as error:
            record.update(status='failed', errorType=type(error).__name__, error=str(error))
            log = Path('/tmp') / f'{role}-server.log'
            if log.exists():
                record['serverLogTail'] = log.read_text(errors='replace')[-14000:]
            print(f'[{role}] Failed: {error}', flush=True)
        finally:
            if server:
                try:
                    os.killpg(server.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
                try:
                    server.wait(timeout=45)
                except subprocess.TimeoutExpired:
                    os.killpg(server.pid, signal.SIGKILL)
                    server.wait(timeout=10)
            record['elapsedSeconds'] = time.monotonic() - started
            save()
            time.sleep(3)
    report['status'] = 'passed' if all(model['status'] == 'passed' for model in report['models'].values()) else 'failed'
    save()
    return report['status'] == 'passed'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile', type=Path, required=True)
    parser.add_argument('--node', type=Path)
    parser.add_argument('--client', type=Path)
    parser.add_argument('--fixture', type=Path)
    parser.add_argument('--report', type=Path)
    parser.add_argument('--roles', default='embedding,whisper,chat')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--stage-model-inventory', type=Path,
                      help='Hash all three already provisioned snapshots; no download or GPU execution')
    mode.add_argument('--prepared-model-inventory', type=Path,
                      help='Serve preprovisioned snapshots as UID10001 with verified read-only mounts; never chmod/download')
    args = parser.parse_args()
    if args.stage_model_inventory:
        inventory = model_inventory(json.loads(args.profile.read_text()))
        with args.stage_model_inventory.open('x') as output:
            output.write(json.dumps(inventory, indent=2) + '\n')
        print(json.dumps({'status': inventory['status'], 'models': len(inventory['models'])}))
        sys.exit(0)
    for field in ('node', 'client', 'fixture', 'report'):
        if getattr(args, field) is None:
            parser.error('--' + field + ' is required for serving')
    sys.exit(0 if run(args) else 1)
