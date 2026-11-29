"""CPU-only compatibility checks for the package candidate; never GPU qualification."""
import argparse
import hashlib
import hmac
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import socket
import ssl
import subprocess
import sys
import tempfile
import threading

HERE = Path(__file__).resolve().parent


def command(*args, timeout=90):
    result = subprocess.run(args, check=True, text=True, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=timeout,
                            env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
    return result.stdout


def crypto_vectors():
    if hashlib.sha256(b'abc').hexdigest() != 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad':
        raise ValueError('SHA256 vector failed')
    if hmac.new(b'\x0b' * 20, b'Hi There', 'sha256').hexdigest() != 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7':
        raise ValueError('RFC4231 HMAC vector failed')
    if hashlib.pbkdf2_hmac('sha256', b'password', b'salt', 1).hex() != '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b':
        raise ValueError('PBKDF2-SHA256 vector failed')
    if ssl.create_default_context().cert_store_stats()['x509_ca'] == 0:
        raise ValueError('System HTTPS CA store is empty')
    return {'vectors': ['SHA256', 'RFC4231-HMAC-SHA256', 'PBKDF2-SHA256'],
            'openssl': ssl.OPENSSL_VERSION, 'systemCaStorePresent': True,
            'fipsCertificationClaimed': False}


def receive_exact(stream, length):
    data = b''
    while len(data) < length:
        chunk = stream.recv(length - len(data))
        if not chunk:
            raise ValueError('TLS peer closed before the complete message')
        data += chunk
    return data


def tls_roundtrip():
    with tempfile.TemporaryDirectory(prefix='videoq-tls-') as temporary:
        root = Path(temporary)
        key, cert = root / 'key.pem', root / 'cert.pem'
        command('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-noenc',
                '-keyout', str(key), '-out', str(cert), '-days', '1',
                '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost')
        server_context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        server_context.load_cert_chain(cert, key)
        client_context = ssl.create_default_context(cafile=str(cert))
        errors = []
        with socket.socket() as listener:
            listener.settimeout(10)
            listener.bind(('127.0.0.1', 0))
            listener.listen(1)
            def serve():
                try:
                    connection, _ = listener.accept()
                    connection.settimeout(10)
                    with server_context.wrap_socket(connection, server_side=True) as secure:
                        if receive_exact(secure, 9) != b'candidate':
                            raise ValueError('TLS request mismatch')
                        secure.sendall(b'verified')
                except Exception as error:
                    errors.append(error)
            thread = threading.Thread(target=serve, daemon=True)
            thread.start()
            try:
                with socket.create_connection(listener.getsockname(), timeout=10) as connection:
                    with client_context.wrap_socket(connection, server_hostname='localhost') as secure:
                        secure.sendall(b'candidate')
                        if receive_exact(secure, 8) != b'verified':
                            raise ValueError('TLS response mismatch')
                        version = secure.version()
            finally:
                thread.join(timeout=12)
            if thread.is_alive() or errors:
                raise ValueError(f'TLS server failed: {errors}')
        return {'certificateVerified': True, 'hostnameVerified': 'localhost',
                'protocol': version, 'externalNetwork': False}


def dns_roundtrip():
    import dns.exception
    import dns.message
    query = dns.message.make_query('example.org.', 'A')
    decoded = dns.message.from_wire(query.to_wire())
    if decoded.id != query.id or decoded.question != query.question:
        raise ValueError('DNS wire roundtrip mismatch')
    try:
        dns.message.from_wire(b'\x00')
    except dns.exception.FormError:
        pass
    else:
        raise ValueError('Truncated DNS message accepted')
    return {'wireRoundtrip': True, 'truncatedRejected': True, 'externalNetwork': False}


def installed_versions():
    if platform.machine() != 'x86_64' or sys.version_info[:2] != (3, 12):
        raise ValueError('Expected AMD64 Python3.12 candidate runtime')
    pins = json.loads((HERE / 'inputs.json').read_text())
    actual = {}
    for pin in pins['osPackages']:
        version = command('dpkg-query', '-W', '-f=${Version}', pin['name']).strip()
        if version != pin['version']:
            raise ValueError(f"Wrong installed version: {pin['name']}={version}")
        actual[pin['name']] = version
    version = importlib.metadata.version('dnspython')
    if version != pins['pythonPatch']['version']:
        raise ValueError('Wrong dnspython version')
    return {'osPackages': actual, 'dnspython': version}


def native_commands():
    return {name: command(*args).splitlines()[0] for name, args in {
        'openssl': ('openssl', 'version'), 'apt': ('apt-cache', '--version'),
        'gpg': ('gpg', '--version'), 'gpgv': ('gpgv', '--version')}.items()}


def vllm_cli():
    cli = command(sys.executable, '-m', 'vllm.entrypoints.cli.main', '--help', timeout=120)
    if 'serve' not in cli or 'usage:' not in cli.lower():
        raise ValueError('vLLM CLI help contract missing')
    return {'command': 'python3 -m vllm.entrypoints.cli.main --help',
            'sha256': hashlib.sha256(cli.encode()).hexdigest(),
            'serveSubcommandPresent': True}


def no_cuda_device():
    import torch
    return not torch.cuda.is_available() and torch.cuda.device_count() == 0


def expected_cpu_cli_stop(error):
    if not isinstance(error, subprocess.CalledProcessError) or error.returncode != 1:
        return False
    stderr = error.stderr or ''
    if isinstance(stderr, bytes):
        stderr = stderr.decode(errors='replace')
    lines = stderr.strip().splitlines()
    return bool(lines and '/vllm/config/device.py' in stderr
                and lines[-1].startswith('RuntimeError: Failed to infer device type,'))


def execute_checks(steps, diagnostic_only=False, cpu_only=False):
    result = {'status': 'running', 'checks': {}, 'gpuExecution': False,
              'diagnosticOnly': diagnostic_only, 'cpuOnly': cpu_only, 'cliCheckSatisfied': False,
              'qualification': 'CPU compatibility/diagnostic only; not serving or GPU approval'}
    for name, operation in steps:
        try:
            result['checks'][name] = operation()
        except Exception as error:
            result.update(status='failed', failedCheck=name,
                          errorType=type(error).__name__, error=str(error))
            if isinstance(error, (subprocess.CalledProcessError, subprocess.TimeoutExpired)):
                result['command'] = list(error.cmd)
                result['returnCode'] = getattr(error, 'returncode', None)
                for field in ('stdout', 'stderr'):
                    value = getattr(error, field, None) or ''
                    if isinstance(value, bytes):
                        value = value.decode(errors='replace')
                    result[field + 'Tail'] = value[-16000:]
            if cpu_only and name == 'vllmCli' and expected_cpu_cli_stop(error):
                # A matching upstream CPU-only stop is not a passed CLI check.
                # Every other CLI failure, or this failure with a visible GPU,
                # remains failed. Default/full GPU probes never use this path.
                try:
                    absent = no_cuda_device()
                except Exception as observation_error:
                    result['cudaObservationError'] = str(observation_error)
                    absent = False
                if absent:
                    result.update(status='cpu-checks-passed-gpu-cli-pending',
                                  deferredChecks=['vllmCli'], upstreamBaselineRun=46239218118)
            return result
    result['status'] = 'passed'
    result['cliCheckSatisfied'] = 'vllmCli' in result['checks']
    return result


def probe(cli_only=False, cpu_only=False):
    steps = [('vllmCli', vllm_cli)] if cli_only else [
        ('installedVersions', installed_versions), ('crypto', crypto_vectors),
        ('tls', tls_roundtrip), ('dns', dns_roundtrip),
        ('nativeCommands', native_commands), ('vllmCli', vllm_cli)]
    return execute_checks(steps, diagnostic_only=cli_only, cpu_only=cpu_only)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--cpu-only', action='store_true',
                      help='Run CPU checks; retain the exact upstream no-GPU CLI stop as an unmet GPU requirement')
    mode.add_argument('--cli-only', action='store_true',
                        help='Diagnostic only: inspect upstream/candidate CLI without package-update assertions')
    args = parser.parse_args()
    result = probe(cli_only=args.cli_only, cpu_only=args.cpu_only)
    print(json.dumps(result))
    sys.exit(0 if result['status'] in ('passed', 'cpu-checks-passed-gpu-cli-pending') else 1)
