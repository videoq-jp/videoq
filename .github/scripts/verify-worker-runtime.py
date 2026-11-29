#!/usr/bin/env python3
"""Prove the upstream hashlib backport in the immutable image before fixed VEX."""
import argparse
import hashlib
import json
import pathlib
import re
import subprocess
import tarfile
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
FILES = ['runtime_security.py', 'lambda_handler.py']
BACKPORT = ROOT / 'apps/worker/security/cpython-hashlib/manifest.json'
FIPS_CONFIG = '''config_diagnostics = 1
openssl_conf = openssl_init
[openssl_init]
providers = provider_sect
alg_section = algorithm_sect
[provider_sect]
base = base_sect
default = default_sect
[base_sect]
activate = 1
[default_sect]
activate = 1
[algorithm_sect]
default_properties = fips=yes
'''
FIPS_PROBE = '''import _hashlib,json
if _hashlib.get_fips_mode()!=1:raise RuntimeError('Missing startup FIPS properties')
results=[]
for name in ['openssl_sha256','openssl_md5']:
 for used in [True,False]:
  try:getattr(_hashlib,name)(b'synthetic',usedforsecurity=used)
  except ValueError:outcome='refused'
  else:outcome='allowed'
  results.append([name,used,outcome])
print(json.dumps({'fipsMode':1,'results':results}))
'''
FIPS_EXPECTED = {'fipsMode': 1, 'results': [
    ['openssl_sha256', True, 'refused'], ['openssl_sha256', False, 'allowed'],
    ['openssl_md5', True, 'refused'], ['openssl_md5', False, 'allowed'],
]}
PROBE = r'''
import sys,json,hashlib,pathlib,subprocess,platform,_hashlib,os,tempfile
expected=json.loads(sys.argv[1])
def require(condition,message):
 if not condition:raise RuntimeError(message)
require(platform.machine() in ('aarch64','arm64'), 'Expected native ARM64 runtime')
for name,digest in expected.items():
 require(hashlib.sha256(pathlib.Path('/var/task/worker_python',name).read_bytes()).hexdigest()==digest, 'Runtime source differs from reviewed guard')
from worker_python import runtime_security
runtime_security.verify_hashlib_runtime()
from worker_python import lambda_handler
for name,module in [('runtime_security.py',runtime_security),('lambda_handler.py',lambda_handler)]:
 require(pathlib.Path(module.__file__).resolve()==pathlib.Path('/var/task/worker_python',name).resolve(), 'Loaded module differs from reviewed source path')
mode=_hashlib.get_fips_mode()
checks=[]
backport=None
if sys.version_info[:3]==(3,14,10):
 require(mode==0, 'Affected FIPS configuration')
 original_get_fips_mode=_hashlib.get_fips_mode
 _hashlib.get_fips_mode=lambda:1
 for action in [runtime_security.verify_hashlib_runtime,lambda:lambda_handler.handler({'Records':[]},None)]:
  try:action()
  except RuntimeError as error:require('CVE-2026-119170' in str(error), 'Missing FIPS refusal reason')
  else:raise AssertionError('Affected FIPS configuration was accepted')
 child=subprocess.run([sys.executable,'-c','import _hashlib;_hashlib.get_fips_mode=lambda:1;import worker_python.lambda_handler'],capture_output=True,text=True,timeout=30)
 require(child.returncode!=0 and 'CVE-2026-119170' in child.stderr, 'Import did not reject FIPS')
 checks=['guard','import','invocation']
 _hashlib.get_fips_mode=original_get_fips_mode
 manifest=json.loads(sys.argv[2])
 receipt=json.loads(pathlib.Path('/opt/videoq-runtime/hashlib-backport/receipt.json').read_text())
 require(receipt.get('schemaVersion')==1 and receipt.get('source')==manifest, 'Backport source receipt mismatch')
 require(receipt.get('python')==list(sys.version_info[:3]) and receipt.get('machine')==platform.machine(), 'Backport ABI receipt mismatch')
 module=pathlib.Path(_hashlib.__file__).resolve()
 require(str(module)=='/var/lang/lib/python3.14/lib-dynload/_hashlib.cpython-314-aarch64-linux-gnu.so', 'Unexpected loaded hashlib path')
 checksum=hashlib.sha256(module.read_bytes()).hexdigest()
 require(checksum==receipt.get('moduleSha256'), 'Loaded hashlib binary differs from backport receipt')
 # Use a fresh process with FIPS properties set BEFORE Python/module startup.
 # Toggling properties after digest caching is not a valid enforcement test.
 with tempfile.TemporaryDirectory() as directory:
  config=pathlib.Path(directory)/'fips.cnf'
  config.write_text(__FIPS_CONFIG__)
  child=subprocess.run([sys.executable,'-S','-c',__FIPS_PROBE__],env={**os.environ,'OPENSSL_CONF':str(config)},capture_output=True,text=True,timeout=30)
  require(child.returncode==0, 'Native hashlib startup probe failed: '+child.stderr)
  startup=json.loads(child.stdout)
 require(startup==__FIPS_EXPECTED__, 'Upstream hashlib security semantics are not fixed')
 backport={'receipt':receipt,'modulePath':str(module),'moduleSha256':checksum,'fipsStartup':startup}
print(json.dumps({'python':list(sys.version_info[:3]),'fipsMode':mode,'fipsRefusalChecks':checks,'sources':expected,'hashlibBackport':backport}))
'''
PROBE = PROBE.replace('__FIPS_CONFIG__', repr(FIPS_CONFIG)).replace('__FIPS_PROBE__', repr(FIPS_PROBE)).replace('__FIPS_EXPECTED__', repr(FIPS_EXPECTED))


def validate(receipt, expected, manifest=None):
    if receipt.get('sources') != expected:
        raise ValueError('Unverified runtime source')
    version = receipt.get('python')
    if not isinstance(version, list) or len(version) != 3 or any(type(n) is not int for n in version):
        raise ValueError('Missing Python runtime version')
    if version == [3, 14, 10] and (receipt.get('fipsMode') != 0 or receipt.get('fipsRefusalChecks') != ['guard', 'import', 'invocation']):
        raise ValueError('Incomplete FIPS refusal proof')
    if version == [3, 14, 10]:
        manifest = manifest if manifest is not None else json.loads(BACKPORT.read_text())
        backport = receipt.get('hashlibBackport') or {}
        build = backport.get('receipt') or {}
        if (build.get('schemaVersion') != 1 or build.get('source') != manifest
                or build.get('python') != version or build.get('machine') not in ('aarch64', 'arm64')
                or not isinstance(backport.get('moduleSha256'), str)
                or not re.fullmatch(r'[a-f0-9]{64}', backport['moduleSha256'])
                or build.get('moduleSha256') != backport['moduleSha256']
                or not isinstance(build.get('originalModuleSha256'), str)
                or not re.fullmatch(r'[a-f0-9]{64}', build['originalModuleSha256'])
                or backport.get('modulePath') != '/var/lang/lib/python3.14/lib-dynload/_hashlib.cpython-314-aarch64-linux-gnu.so'
                or backport.get('fipsStartup') != FIPS_EXPECTED):
            raise ValueError('Incomplete upstream hashlib backport proof')
    return receipt


def _validate_scan_runtime(proof, inventory):
    if not isinstance(proof, dict) or not isinstance(inventory, dict):
        raise ValueError('Missing image proof or inventory')
    if not isinstance(proof.get('runtime'), dict) or proof['runtime'].get('python') != [3, 14, 10]:
        raise ValueError('Fixed hashlib policy requires proof for the exact Python release')
    expected = {name: hashlib.sha256((ROOT / 'apps/worker/worker_python' / name).read_bytes()).hexdigest() for name in FILES}
    validate(proof['runtime'], expected)
    source = inventory.get('source') or {}
    metadata = source.get('metadata') or {}
    if (source.get('type') != 'image' or proof.get('configDigest') != metadata.get('imageID')
            or not isinstance(proof.get('configDigest'), str)
            or not re.fullmatch(r'sha256:[a-f0-9]{64}', proof['configDigest'])
            or metadata.get('architecture') != 'arm64' or metadata.get('os') != 'linux'):
        raise ValueError('Worker proof does not match the scanned image/config/platform')
    return source, metadata


def validate_scan_binding(proof, inventory):
    """Production requires an immutable registry identity, never a CI proof."""
    _source, metadata = _validate_scan_runtime(proof, inventory)
    image = proof.get('image')
    if ('localCandidate' in proof or not isinstance(image, str)
            or not re.fullmatch(r'[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}', image)
            or not isinstance(metadata.get('repoDigests'), list)
            or image not in metadata['repoDigests']
            or metadata.get('manifestDigest') != image.rsplit('@', 1)[1]):
        raise ValueError('Worker proof does not match the scanned immutable image')
    return proof


def validate_candidate_scan_binding(proof, inventory, source_argument):
    """Only the named local Docker build may use a config-bound CI proof."""
    source, metadata = _validate_scan_runtime(proof, inventory)
    candidate = proof.get('localCandidate')
    if ('image' in proof or not isinstance(candidate, str)
            or not re.fullmatch(r'[a-z0-9][a-z0-9._-]*:[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}', candidate)
            or source_argument != 'docker:' + candidate
            or source.get('name') != candidate.rsplit(':', 1)[0]
            or not isinstance(metadata.get('tags'), list) or candidate not in metadata['tags']):
        raise ValueError('Worker candidate proof requires the exact local Docker scan; registry proof is separate')
    return proof


def probe(image_id):
    expected = {name: hashlib.sha256((ROOT / 'apps/worker/worker_python' / name).read_bytes()).hexdigest() for name in FILES}
    manifest = json.loads(BACKPORT.read_text())
    result = subprocess.run(['docker', 'run', '--rm', '--platform', 'linux/arm64', '--network', 'none', '--read-only', '--user', '10001:10001', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m', '--entrypoint', '/var/lang/bin/python3.14', image_id, '-c', PROBE, json.dumps(expected), json.dumps(manifest)], check=True, capture_output=True, text=True, timeout=90)
    return validate(json.loads(result.stdout), expected, manifest)


def configuration_digest(identity):
    """Classic Docker reports a config ID; containerd may report an OCI index."""
    image_id = identity.get('Id')
    if not isinstance(image_id, str) or not re.fullmatch(r'sha256:[a-f0-9]{64}', image_id):
        raise ValueError('Missing immutable Docker image identity')
    if not identity.get('Descriptor'):
        return image_id
    with tempfile.TemporaryDirectory(prefix='videoq-worker-config-') as directory:
        archive = pathlib.Path(directory) / 'image.tar'
        subprocess.run(['docker', 'image', 'save', '--platform', 'linux/arm64', '--output', str(archive), image_id],
                       check=True, capture_output=True, text=True, timeout=180)
        with tarfile.open(archive) as bundle:
            manifests = json.load(bundle.extractfile('manifest.json'))
            if not isinstance(manifests, list) or len(manifests) != 1:
                raise ValueError('Expected exactly one exported ARM64 image')
            config = manifests[0].get('Config')
            if not isinstance(config, str) or not re.fullmatch(r'(?:blobs/sha256/)?[a-f0-9]{64}(?:\.json)?', config):
                raise ValueError('Invalid exported config identity')
            member = bundle.getmember(config)
            if not member.isfile() or member.size > 16 * 1024 * 1024:
                raise ValueError('Invalid exported image configuration')
            payload = bundle.extractfile(member).read()
            digest = hashlib.sha256(payload).hexdigest()
            if config.rsplit('/', 1)[-1].removesuffix('.json') != digest:
                raise ValueError('Exported config checksum mismatch')
            parsed = json.loads(payload)
            if parsed.get('architecture') != 'arm64' or parsed.get('os') != 'linux':
                raise ValueError('Exported config platform mismatch')
            return 'sha256:' + digest


def verify(image):
    if not re.fullmatch(r'[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}', image):
        raise ValueError('An immutable registry image is required')
    subprocess.run(['docker', 'pull', '--platform', 'linux/arm64', image], check=True, stdout=subprocess.DEVNULL, timeout=600)
    identity = json.loads(subprocess.run(['docker', 'image', 'inspect', image], check=True, capture_output=True, text=True, timeout=30).stdout)[0]
    if identity.get('Architecture') != 'arm64' or identity.get('Os') != 'linux' or image not in identity.get('RepoDigests', []):
        raise ValueError('Production image identity mismatch')
    receipt = probe(identity['Id'])
    return {'image': image, 'configDigest': configuration_digest(identity), 'dockerImageId': identity['Id'], 'runtime': receipt}


def verify_local(image):
    """CI candidates cannot masquerade as a production registry-image proof."""
    if not re.fullmatch(r'[a-z0-9][a-z0-9./:_-]*', image):
        raise ValueError('A local candidate image name is required')
    identity = json.loads(subprocess.run(['docker', 'image', 'inspect', image], check=True, capture_output=True, text=True, timeout=30).stdout)[0]
    if identity.get('Architecture') != 'arm64' or identity.get('Os') != 'linux':
        raise ValueError('Expected a native ARM64 Lambda candidate')
    receipt = probe(identity['Id'])
    return {'localCandidate': image, 'configDigest': configuration_digest(identity), 'dockerImageId': identity['Id'], 'runtime': receipt}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--image')
    source.add_argument('--local-image')
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    args.output.write_text(json.dumps(verify(args.image) if args.image else verify_local(args.local_image), indent=2) + '\n')
