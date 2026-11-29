import importlib.util
import copy
import json
import hashlib
import io
import tarfile
import pathlib
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('verify_worker_runtime', pathlib.Path(__file__).with_name('verify-worker-runtime.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class RuntimeProof(unittest.TestCase):
    def valid_receipt(self, expected):
        checksum = 'a' * 64
        return {'python': [3, 14, 10], 'fipsMode': 0, 'sources': expected,
                'fipsRefusalChecks': ['guard', 'import', 'invocation'],
                'hashlibBackport': {
                    'receipt': {'schemaVersion': 1, 'python': [3, 14, 10], 'machine': 'aarch64',
                                'source': json.loads(module.BACKPORT.read_text()), 'moduleSha256': checksum,
                                'originalModuleSha256': 'b' * 64},
                    'moduleSha256': checksum,
                    'modulePath': '/var/lang/lib/python3.14/lib-dynload/_hashlib.cpython-314-aarch64-linux-gnu.so',
                    'fipsStartup': copy.deepcopy(module.FIPS_EXPECTED)}}

    def test_requires_all_fips_checks_and_source_identity(self):
        expected = {'guard.py': 'a' * 64}
        valid = self.valid_receipt(expected)
        self.assertEqual(module.validate(valid, expected), valid)
        for change in [{'sources': {}}, {'python': None}, {'fipsMode': 1}, {'fipsRefusalChecks': ['guard']}, {'fipsRefusalChecks': []}]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                module.validate({**valid, **change}, expected)

    def test_refuses_incomplete_stale_or_unfixed_backport_proof(self):
        expected = {'guard.py': 'a' * 64}
        for changed in ['missing', 'source', 'abi', 'binary', 'path', 'native']:
            receipt = self.valid_receipt(expected)
            backport = receipt['hashlibBackport']
            if changed == 'missing': receipt['hashlibBackport'] = None
            elif changed == 'source': backport['receipt']['source']['sourceCommit'] = '0' * 40
            elif changed == 'abi': backport['receipt']['machine'] = 'x86_64'
            elif changed == 'binary': backport['moduleSha256'] = 'b' * 64
            elif changed == 'path': backport['modulePath'] = '/alternate/_hashlib.so'
            elif changed == 'native': backport['fipsStartup']['results'][0][2] = 'allowed'
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                module.validate(receipt, expected)

    def test_rejects_reusing_proof_for_another_scanned_image(self):
        expected = {name: hashlib.sha256((module.ROOT / 'apps/worker/worker_python' / name).read_bytes()).hexdigest() for name in module.FILES}
        proof = {'image': 'registry.example/worker@sha256:' + 'c' * 64,
                 'configDigest': 'sha256:' + 'd' * 64, 'runtime': self.valid_receipt(expected)}
        inventory = {'source': {'type': 'image', 'metadata': {
            'repoDigests': [proof['image']], 'imageID': proof['configDigest'],
            'manifestDigest': 'sha256:' + 'c' * 64, 'architecture': 'arm64', 'os': 'linux'}}}
        self.assertIs(module.validate_scan_binding(proof, inventory), proof)
        changed = copy.deepcopy(proof)
        changed['runtime']['python'] = [3, 14, 11]
        with self.assertRaisesRegex(ValueError, 'exact Python release'):
            module.validate_scan_binding(changed, inventory)
        for field, value in [('repoDigests', []), ('repoDigests', proof['image']),
                             ('imageID', 'sha256:' + 'e' * 64),
                             ('manifestDigest', 'sha256:' + 'f' * 64),
                             ('architecture', 'amd64'), ('os', 'windows')]:
            changed = copy.deepcopy(inventory)
            changed['source']['metadata'][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                module.validate_scan_binding(proof, changed)

    def test_local_candidate_is_bound_to_exact_docker_tag_config_and_native_runtime(self):
        expected = {name: hashlib.sha256((module.ROOT / 'apps/worker/worker_python' / name).read_bytes()).hexdigest() for name in module.FILES}
        proof = {'localCandidate': 'videoq-worker:ci', 'configDigest': 'sha256:' + 'd' * 64,
                 'runtime': self.valid_receipt(expected)}
        inventory = {'source': {'type': 'image', 'name': 'videoq-worker', 'metadata': {
            'imageID': proof['configDigest'], 'tags': ['videoq-worker:ci'],
            'architecture': 'arm64', 'os': 'linux'}}}
        self.assertIs(module.validate_candidate_scan_binding(proof, inventory, 'docker:videoq-worker:ci'), proof)
        for change in [lambda p, i: p.update(image='registry/worker@sha256:' + 'c' * 64),
                       lambda p, i: p.update(localCandidate='other:ci'),
                       lambda p, i: p.update(configDigest='sha256:' + 'e' * 64),
                       lambda p, i: p['runtime'].update(python=[3, 14, 11]),
                       lambda p, i: p['runtime']['hashlibBackport']['fipsStartup'].update(results=[]),
                       lambda p, i: i['source'].update(name='other'),
                       lambda p, i: i['source']['metadata'].update(tags=['other:ci']),
                       lambda p, i: i['source']['metadata'].update(architecture='amd64')]:
            changed, scanned = copy.deepcopy(proof), copy.deepcopy(inventory)
            change(changed, scanned)
            with self.assertRaises(ValueError):
                module.validate_candidate_scan_binding(changed, scanned, 'docker:videoq-worker:ci')
        for source in ['registry:videoq-worker:ci', 'docker:other:ci', None]:
            with self.subTest(source=source), self.assertRaises(ValueError):
                module.validate_candidate_scan_binding(proof, inventory, source)
        with self.assertRaises(ValueError):
            module.validate_scan_binding(proof, inventory)

    def test_registry_proof_cannot_also_claim_to_be_a_local_candidate(self):
        expected = {name: hashlib.sha256((module.ROOT / 'apps/worker/worker_python' / name).read_bytes()).hexdigest() for name in module.FILES}
        image = 'registry.example/worker@sha256:' + 'c' * 64
        proof = {'image': image, 'localCandidate': 'videoq-worker:ci',
                 'configDigest': 'sha256:' + 'd' * 64, 'runtime': self.valid_receipt(expected)}
        inventory = {'source': {'type': 'image', 'metadata': {'repoDigests': [image],
            'manifestDigest': 'sha256:' + 'c' * 64, 'imageID': proof['configDigest'],
            'architecture': 'arm64', 'os': 'linux'}}}
        with self.assertRaises(ValueError):
            module.validate_scan_binding(proof, inventory)

    def test_refuses_mutable_or_option_like_image_before_docker(self):
        for image in ['registry/worker:latest', '--privileged', 'registry/worker@sha256:short']:
            with patch.object(module.subprocess, 'run') as run, self.assertRaises(ValueError):
                module.verify(image)
            run.assert_not_called()

    def test_classic_docker_config_id_needs_no_image_export(self):
        with patch.object(module.subprocess, 'run') as run:
            self.assertEqual(module.configuration_digest({'Id': 'sha256:' + 'a' * 64}), 'sha256:' + 'a' * 64)
        run.assert_not_called()

    def test_containerd_index_is_never_mistaken_for_the_config_digest(self):
        for change in ['none', 'checksum', 'platform', 'ambiguous', 'traversal']:
            config = json.dumps({'architecture': 'amd64' if change == 'platform' else 'arm64', 'os': 'linux'}).encode()
            digest = hashlib.sha256(config).hexdigest()
            name = 'blobs/sha256/' + ('0' * 64 if change == 'checksum' else digest)
            if change == 'traversal': name = '../config.json'
            manifests = [{'Config': name}]
            if change == 'ambiguous': manifests.append({'Config': name})

            def export(command, **kwargs):
                output = pathlib.Path(command[command.index('--output') + 1])
                with tarfile.open(output, 'w') as bundle:
                    for path, payload in [('manifest.json', json.dumps(manifests).encode()), (name, config)]:
                        entry = tarfile.TarInfo(path); entry.size = len(payload)
                        bundle.addfile(entry, io.BytesIO(payload))

            identity = {'Id': 'sha256:' + 'f' * 64, 'Descriptor': {'mediaType': 'application/vnd.oci.image.index.v1+json'}}
            with self.subTest(change=change), patch.object(module.subprocess, 'run', side_effect=export):
                if change == 'none':
                    self.assertEqual(module.configuration_digest(identity), 'sha256:' + digest)
                    self.assertNotEqual(module.configuration_digest(identity), identity['Id'])
                else:
                    with self.assertRaises(ValueError): module.configuration_digest(identity)

    def test_probe_checks_source_identity_even_with_python_optimization(self):
        import hashlib
        import json
        import os
        import subprocess
        import sys
        # Simulated native files/imports keep this protocol test independent of
        # private production images. The separate actual-image probe covers FIPS.
        prefix = '''
import sys,json,hashlib,pathlib,subprocess,platform,_hashlib,types
platform.machine=lambda:'aarch64'
sys.version_info=(3,14,11)
_hashlib.get_fips_mode=lambda:0
original=pathlib.Path.read_bytes
pathlib.Path.read_bytes=lambda p:b'reviewed source' if str(p).startswith('/var/task/') else original(p)
package=types.ModuleType('worker_python')
for name in ['runtime_security','lambda_handler']:
 module=types.ModuleType(name);module.__file__='/var/task/worker_python/'+name+'.py'
 setattr(package,name,module)
package.runtime_security.verify_hashlib_runtime=lambda:None
sys.modules['worker_python']=package
'''
        digest = hashlib.sha256(b'reviewed source').hexdigest()
        for optimize in ['0', '1']:
            for valid in [True, False]:
                expected = {name: digest if valid else '0' * 64 for name in module.FILES}
                with self.subTest(optimize=optimize, valid=valid):
                    result = subprocess.run([sys.executable, '-c', prefix + module.PROBE, json.dumps(expected)],
                        env={**os.environ, 'PYTHONOPTIMIZE': optimize}, capture_output=True, text=True, timeout=30)
                    if valid:
                        self.assertEqual(result.returncode, 0, result.stderr)
                        self.assertEqual(json.loads(result.stdout)['sources'], expected)
                    else:
                        self.assertNotEqual(result.returncode, 0)
                        self.assertIn('Runtime source differs', result.stderr)
            expected = {name: digest for name in module.FILES}
            wrong_import = "package.lambda_handler.__file__='/alternate/lambda_handler.py'\n"
            with self.subTest(optimize=optimize, altered_import=True):
                result = subprocess.run([sys.executable, '-c', prefix + wrong_import + module.PROBE, json.dumps(expected)],
                    env={**os.environ, 'PYTHONOPTIMIZE': optimize}, capture_output=True, text=True, timeout=30)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('Loaded module differs', result.stderr)
