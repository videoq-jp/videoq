"""Native acceptance for the installed extension, using an external manifest."""
import _hashlib
import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import sysconfig
import tempfile


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


CONFIG = '''config_diagnostics = 1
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
SCRIPT = '''import _hashlib,json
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
EXPECTED = {'fipsMode': 1, 'results': [
    ['openssl_sha256', True, 'refused'], ['openssl_sha256', False, 'allowed'],
    ['openssl_md5', True, 'refused'], ['openssl_md5', False, 'allowed'],
]}


def check_crypto():
    require(_hashlib.openssl_sha256(b'abc').hexdigest() == 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'SHA256 regression')
    require(_hashlib.hmac_digest(b'\x0b' * 20, b'Hi There', 'sha256').hex() == 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7', 'RFC4231 HMAC regression')
    require(_hashlib.pbkdf2_hmac('sha256', b'password', b'salt', 1, 32).hex() == '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b', 'PBKDF2 regression')
    with tempfile.TemporaryDirectory() as directory:
        config = Path(directory) / 'fips.cnf'
        config.write_text(CONFIG)
        child = subprocess.run([sys.executable, '-I', '-S', '-c', SCRIPT],
                               env={**os.environ, 'OPENSSL_CONF': str(config)},
                               check=True, capture_output=True, text=True, timeout=30)
        startup = json.loads(child.stdout)
    require(startup == EXPECTED, 'Upstream FIPS semantics are not fixed')
    return startup


def module_identity():
    origin = Path(_hashlib.__file__).resolve()
    expected_path = Path(sysconfig.get_config_var('DESTSHARED')) / ('_hashlib' + sysconfig.get_config_var('EXT_SUFFIX'))
    require(origin == expected_path.resolve(), 'Unexpected hashlib load path')
    return origin, hashlib.sha256(origin.read_bytes()).hexdigest()


def verify(manifest_path):
    manifest = json.loads(Path(manifest_path).read_text())
    receipt = json.loads(Path('/opt/videoq-runtime/hashlib-backport/receipt.json').read_text())
    require(sys.version_info[:3] == (3, 14, 10) and receipt.get('python') == [3, 14, 10], 'Unexpected Python ABI')
    require(receipt.get('source') == manifest and receipt.get('machine') == platform.machine(), 'Backport source/architecture mismatch')
    origin, checksum = module_identity()
    require(checksum == receipt.get('moduleSha256'), 'Loaded hashlib binary checksum mismatch')
    startup = check_crypto()
    return {'python': list(sys.version_info[:3]), 'machine': platform.machine(),
            'modulePath': str(origin), 'moduleSha256': checksum, 'source': manifest,
            'normalVectors': ['SHA256', 'RFC4231-HMAC-SHA256', 'PBKDF2-SHA256'], 'fipsStartup': startup}


if __name__ == '__main__':
    if sys.argv[1:] == ['--distro']:
        origin, checksum = module_identity()
        result = {'distributionSupplied': True, 'python': sys.version, 'machine': platform.machine(),
                  'modulePath': str(origin), 'moduleSha256': checksum, 'fipsStartup': check_crypto()}
    else:
        result = verify(sys.argv[1])
    print(json.dumps(result, indent=2))
