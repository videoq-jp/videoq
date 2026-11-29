"""Real OCI transfer and source-loss acceptance; opt in on a Docker host."""
import json
import hashlib
import os
from pathlib import Path
import subprocess
import shutil
import tarfile
import uuid
import tempfile
import time
import unittest
import urllib.request
from unittest.mock import patch

import image_store as m
from import_proof import native_import_ready, wait_for_native_import
from integration_registry import (acquisition_reference, bootstrap_pull_arguments, cache_enabled,
                                  configure_node_cache, run_captured)


def native_import_diagnostics(name):
    """Best-effort evidence; failures must not replace the original assertion."""
    reports = []
    commands = [('docker', 'logs', name),
                ('docker', 'exec', name, 'ctr', 'images', 'list'),
                ('docker', 'exec', name, 'ls', '-la', '/var/lib/rancher/k3s/agent/images'),
                ('docker', 'exec', name, 'cat', '/var/lib/rancher/k3s/agent/images/.cache.json')]
    for arguments in commands:
        try:
            result = subprocess.run(arguments, capture_output=True, text=True, timeout=30)
        except (OSError, subprocess.SubprocessError) as error:
            reports.append('Diagnostic unavailable: ' + type(error).__name__)
            continue
        lines = (result.stdout + result.stderr).splitlines()
        if arguments[1] == 'logs':
            lines = [line for line in lines if any(word in line.lower() for word in
                     ('import', 'image event', 'watcher'))]
        lines = [line for line in lines if not any(word in line.lower() for word in
                 ('token', 'password', 'secret', 'kubeconfig'))]
        reports.append(' '.join(arguments[:2]) + ':\n' + '\n'.join(lines[-100:]))
    return '\n'.join(reports)


@unittest.skipUnless(os.environ.get('VIDEOQ_IMAGE_STORE_INTEGRATION') == '1', 'Requires explicit Docker integration opt-in')
class ImageStoreIntegration(unittest.TestCase):
    def test_all_four_graphs_survive_source_loss_and_store_restart(self):
        pins = json.loads((Path(__file__).resolve().parents[2] / 'infra/ansible/pins.json').read_text())
        image = pins['image_store']['image']
        oras = os.environ['VIDEOQ_ORAS']
        real_run = subprocess.run
        def command(*args, **kw):
            return run_captured(real_run, args, check=True, text=True, capture_output=True, timeout=300, **kw)
        names = ['videoq-store-acceptance-source', 'videoq-store-acceptance-destination']
        # Never replace a container from another invocation or the user's work.
        for name in names:
            exists = real_run(['docker', 'container', 'inspect', name], capture_output=True).returncode == 0
            self.assertFalse(exists, 'Existing acceptance container must be inspected first: ' + name)
        created = []
        volume = 'videoq-store-acceptance-' + uuid.uuid4().hex
        command('docker', 'volume', 'create', volume)
        try:
            for name in names:
                options = ['--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '-v', volume + ':/var/lib/registry'] if name == names[1] else []
                command('docker', 'run', '-d', '--name', name, '-p', '127.0.0.1::5000', *options, acquisition_reference(image))
                created.append(name)
            endpoints = []
            for name in names:
                port = command('docker', 'port', name, '5000/tcp').split(':')[-1]
                endpoint = '127.0.0.1:' + port
                for _ in range(60):
                    try:
                        with urllib.request.urlopen('http://' + endpoint + '/v2/', timeout=2): break
                    except Exception: time.sleep(.5)
                else: self.fail('Registry did not start')
                endpoints.append(endpoint)
            source, destination = endpoints
            digest = image.split('@')[1]
            images = {n: {'repository': 'ghcr.io/videoq-jp/videoq-' + n, 'digest': digest} for n in m.COMPONENTS}
            for n in sorted(m.COMPONENTS):
                fixture_source = acquisition_reference(image) if n == 'api' else source + '/videoq-jp/videoq-api@' + digest
                flags = [] if n == 'api' else ['--from-plain-http']
                command(oras, 'copy', *flags, '--to-plain-http', fixture_source, source + '/videoq-jp/videoq-' + n + ':fixture')
            transfers = []
            def transfer(args, **kw):
                if args[0] == oras and '--to-plain-http' in args and any(a.partition('/')[0] == 'ghcr.io' for a in args):
                    transfers.append(args)
                    args = [source + '/' + a.split('/', 1)[1] if a.partition('/')[0] == 'ghcr.io' else a for a in args]
                    args.insert(2, '--from-plain-http')
                return real_run(args, **kw)
            with patch.object(m, 'ORAS', oras), patch.object(m, 'REGISTRY', destination), patch.object(m.subprocess, 'run', side_effect=transfer):
                m.preserve(images)
                self.assertEqual(len(transfers), 4)
                command('docker', 'stop', names[0])
                transfers.clear()
                m.preserve(images)
                self.assertEqual(transfers, [])
                command('docker', 'rm', '-f', '-v', names[1])
                command('docker', 'run', '-d', '--name', names[1], '-p', '127.0.0.1::5000',
                        '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
                        '-v', volume + ':/var/lib/registry', acquisition_reference(image))
                # A recreated pod has no container filesystem from the old one.
                destination = '127.0.0.1:' + command('docker', 'port', names[1], '5000/tcp').split(':')[-1]
                m.REGISTRY = destination
                for _ in range(60):
                    try:
                        with urllib.request.urlopen('http://' + destination + '/v2/', timeout=2): break
                    except Exception: time.sleep(.5)
                else: self.fail('Restarted registry did not become ready')
                m.preserve(images)
                self.assertEqual(transfers, [])
        finally:
            for name in created: command('docker', 'rm', '-f', '-v', name)
            command('docker', 'volume', 'rm', volume)


@unittest.skipUnless(os.environ.get('VIDEOQ_K3S_IMAGE'), 'Requires pinned privileged K3s CPU integration opt-in')
class K3sImageStoreIntegration(unittest.TestCase):
    def test_cri_mirror_and_native_import_after_runtime_cache_removal(self):
        self.exercise_native_import()

    def test_additional_alias_and_corrupt_archive_require_real_native_evidence(self):
        self.exercise_native_import(extra_alias=True)

    def exercise_native_import(self, extra_alias=False):
        from jinja2 import Template
        import yaml
        root = Path(__file__).resolve().parents[2]
        pins = json.loads((root / 'infra/ansible/pins.json').read_text())
        image = pins['image_store']['image']
        name = 'videoq-store-k3s-acceptance'
        def command(*args, input=None):
            return run_captured(subprocess.run, args, input=input, check=True, text=True, capture_output=True, timeout=240)
        def node(*args, input=None): return command('docker', 'exec', '-i', name, *args, input=input)
        def read_import_state():
            outputs = []
            errors = []
            for arguments in [('cat', '/var/lib/rancher/k3s/agent/images/.cache.json'),
                              ('ctr', 'images', 'list')]:
                try:
                    result = subprocess.run(['docker', 'exec', name, *arguments],
                                            capture_output=True, text=True, timeout=5)
                except (OSError, subprocess.SubprocessError) as error:
                    errors.append(type(error).__name__)
                    outputs.append('')
                    continue
                outputs.append(result.stdout if result.returncode == 0 else '')
                if result.returncode:
                    errors.append('read exit ' + str(result.returncode))
            try:
                cache = json.loads(outputs[0])
            except ValueError:
                cache = {}
            return {'cache': cache, 'images': outputs[1], 'readErrors': errors}
        self.assertNotEqual(subprocess.run(['docker', 'inspect', name], capture_output=True).returncode, 0)
        with tempfile.TemporaryDirectory() as temporary:
            config = Path(temporary)
            (config / 'registries.yaml').write_text('mirrors:\n  ghcr.io:\n    endpoint: ["http://127.0.0.1:5000"]\n' +
                ('  docker.io:\n    endpoint: ["https://mirror.gcr.io"]\n' if cache_enabled() else ''))
            configure_node_cache(config)
            created = False
            try:
                command('docker', 'run', '--privileged', '-d', '--name', name,
                        '--mount', 'type=bind,source=' + str(config) + ',target=/etc/rancher/k3s',
                        acquisition_reference(os.environ['VIDEOQ_K3S_IMAGE']), 'server', '--disable', 'traefik', '--disable', 'servicelb',
                        *(['--disable-default-registry-endpoint'] if cache_enabled() else []))
                created = True
                for _ in range(90):
                    try:
                        if json.loads(node('kubectl', 'get', 'nodes', '-o', 'json'))['items']: break
                    except (subprocess.CalledProcessError, ValueError): pass
                    time.sleep(1)
                node('kubectl', 'wait', '--for=condition=Ready', 'nodes', '--all', '--timeout=180s')
                version = json.loads(node('kubectl', 'version', '-o', 'json'))['serverVersion']['gitVersion']
                self.assertEqual(version, pins['k3s']['version'])
                arch = node('uname', '-m')
                platform = 'linux/' + {'aarch64': 'arm64', 'x86_64': 'amd64'}[arch]
                oras = os.environ.get('VIDEOQ_K3S_ORAS', os.environ['VIDEOQ_ORAS'])
                command('docker', 'cp', oras, name + ':/tmp/videoq-oras')
                node('mkdir', '-p', '/var/lib/videoq-image-store/registry')
                manifest = Template((root / 'infra/ansible/roles/lab/templates/image-registry.yaml.j2').read_text(), autoescape=True).render(image_store=pins['image_store'])
                node('kubectl', 'apply', '-f', '-', input=manifest)
                node('kubectl', '-n', 'kube-system', 'rollout', 'status', 'deployment/videoq-image-store', '--timeout=180s')
                source = 'ghcr.io/videoq-jp/videoq-api@' + image.split('@')[1]
                node('/tmp/videoq-oras', 'copy', '--to-plain-http', acquisition_reference(image),
                     '127.0.0.1:5000/videoq-jp/videoq-api:fixture')
                def pod(podname, policy='Always'):
                    node('kubectl', 'run', podname, '--image=' + source, '--image-pull-policy=' + policy, '--restart=Never', '--command', '--', '/bin/registry', '--version')
                    node('kubectl', 'wait', '--for=jsonpath={.status.phase}=Succeeded', 'pod/' + podname, '--timeout=120s')
                pod('mirror-proof')
                node('kubectl', 'delete', 'pod', 'mirror-proof')
                node('crictl', 'rmi', source)
                pod('mirror-after-removal')
                # Use the production bootstrap pull arguments. The transfer path
                # can report success while compressed layers remain absent after
                # CRI cache removal; --local must rehydrate them before export.
                tasks = yaml.safe_load((root / 'infra/ansible/roles/lab/tasks/image-store.yml').read_text())
                block = next(t['block'] for t in tasks if t['name'] == 'Cache the upstream registry so it can start without an upstream pull')
                pull = next(t['ansible.builtin.command']['argv'] for t in block if t['name'] == 'Fetch the digest-pinned registry image')
                pull = [Template(a, autoescape=True).render(image_store=pins['image_store']) for a in pull[1:]]
                pull = [platform if a == 'linux/amd64' else a for a in pull]
                node(*bootstrap_pull_arguments(pull))
                aliases = [m.archive_ref(ref) for ref in (image, source)]
                export_aliases = aliases + ([m.archive_ref(source) + '-additional'] if extra_alias else [])
                for alias in export_aliases:
                    node('ctr', 'images', 'tag', '--force', source, alias)
                # Exercise the production synchronous export path, including
                # the platform selection, before exposing it to the watcher.
                export = next(t['ansible.builtin.command']['argv'] for t in block if t['name'] == 'Export the registry for native boot-time import')
                export = [Template(a, autoescape=True).render(image_store=pins['image_store']) for a in export[1:]]
                self.assertIn('--local', export, 'Boot archives require synchronous export')
                export = [platform if a == 'linux/amd64' else '/tmp/videoq-store-proof.tar' if a == '/var/lib/rancher/k3s/agent/images/videoq-image-store.partial' else a for a in export]
                node(*export[:-1], *export_aliases)
                # Check actual bytes, not only a successful command or equal
                # source/copy hashes. The old transfer path could exit zero
                # with a tar ending inside a blob.
                from archive_integrity import verify_archive
                exported = config / 'exported-image.tar'
                command('docker', 'cp', name + ':/tmp/videoq-store-proof.tar', str(exported))
                try:
                    integrity = verify_archive(exported)
                except (ValueError, tarfile.TarError):
                    if directory := os.environ.get('VIDEOQ_K3S_PROOF_DIR'):
                        target = Path(directory)
                        target.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(exported, target / ('invalid-export-' + uuid.uuid4().hex + '.tar'))
                    raise
                archive = '/var/lib/rancher/k3s/agent/images/videoq-store-proof.tar'
                size = int(node('stat', '-c', '%s', '/tmp/videoq-store-proof.tar'))
                archive_sha = node('sha256sum', '/tmp/videoq-store-proof.tar').split()[0]
                self.assertEqual(integrity['archiveSha256'], archive_sha)
                self.assertEqual(integrity['archiveBytes'], size)
                digest = image.split('@')[1]
                node('mkdir', '-p', '/var/lib/rancher/k3s/agent/images')
                # K3s already tracks imports internally. Enabling checkpoint
                # output here exposes its native completion record; there is
                # no restart or conditional-cache skipping in this test.
                node('touch', '/var/lib/rancher/k3s/agent/images/.cache.json')
                self.assertFalse(native_import_ready(read_import_state(), archive, aliases, size, digest))
                node('cp', '/tmp/videoq-store-proof.tar', archive + '.partial')
                node('mv', archive + '.partial', archive)
                self.assertEqual(node('sha256sum', archive).split()[0], archive_sha)
                imported = wait_for_native_import(read_import_state, archive, aliases, size, digest)
                if extra_alias:
                    self.assertGreater(len(imported['images']), 2)
                    result = subprocess.run(['docker', 'logs', name], capture_output=True, text=True, check=True, timeout=30)
                    self.assertNotIn('Imported 2 images from ' + archive, result.stdout + result.stderr,
                                     'Additional-alias fixture must demonstrate the old log-count false negative')
                node('kubectl', 'delete', 'pod', 'mirror-after-removal')
                node('crictl', 'rmi', source)
                restored = archive.replace('.tar', '-restored.tar')
                self.assertFalse(native_import_ready(read_import_state(), restored, aliases, size, digest))
                node('mv', archive, restored)
                self.assertEqual(node('sha256sum', restored).split()[0], archive_sha)
                reimported = wait_for_native_import(read_import_state, restored, aliases, size, digest)
                # Never must start by the original digest from imported metadata,
                # rather than silently fetching through a mirror or upstream.
                pod('mirror-imported-without-pull', 'Never')
                negative = None
                if extra_alias:
                    invalid = archive.replace('.tar', '-invalid.tar')
                    bad_bytes = b'not an OCI image archive\n'
                    (config / 'not-an-image.tar').write_bytes(bad_bytes)
                    self.assertFalse(native_import_ready(read_import_state(), invalid, aliases, len(bad_bytes), digest))
                    node('cp', '/etc/rancher/k3s/not-an-image.tar', invalid + '.partial')
                    node('mv', invalid + '.partial', invalid)
                    self.assertEqual(node('sha256sum', invalid).split()[0], hashlib.sha256(bad_bytes).hexdigest())
                    with self.assertRaisesRegex(AssertionError, 'Native K3s import evidence was not ready'):
                        wait_for_native_import(read_import_state, invalid, aliases, len(bad_bytes), digest, timeout=8)
                    self.assertEqual(read_import_state()['readErrors'], [], 'A Docker/setup failure is not a detected invalid archive')
                    result = subprocess.run(['docker', 'logs', name], capture_output=True, text=True, check=True, timeout=30)
                    marker = 'failed to import ' + invalid
                    self.assertIn(marker, (result.stdout + result.stderr).lower())
                    node('kubectl', 'delete', 'pod', 'mirror-imported-without-pull')
                    node('crictl', 'rmi', source)
                    node('cp', '/tmp/videoq-store-proof.tar', invalid + '.partial')
                    node('mv', invalid + '.partial', invalid)
                    self.assertEqual(node('sha256sum', invalid).split()[0], archive_sha)
                    recovery = wait_for_native_import(read_import_state, invalid, aliases, size, digest)
                    pod('mirror-import-recovered-without-pull', 'Never')
                    negative = {'detected': True, 'nativeError': marker, 'dockerReadErrors': [], 'recovery': recovery}
                final_archive = invalid if extra_alias else restored
                final_state = read_import_state()
                self.assertTrue(native_import_ready(final_state, final_archive, aliases, size, digest))
                proof = {'schemaVersion': 1, 'source': os.environ.get('GITHUB_SHA'),
                         'runId': os.environ.get('GITHUB_RUN_ID'), 'platform': platform,
                         'k3sVersion': version, 'k3sImage': os.environ['VIDEOQ_K3S_IMAGE'],
                         'digest': digest, 'requiredAliases': aliases, 'archiveSha256': archive_sha,
                         'archiveIntegrity': integrity, 'exportMode': 'local',
                         'archiveVerifierSha256': hashlib.sha256((root / 'scripts/gitops/archive_integrity.py').read_bytes()).hexdigest(),
                         'archive': archive, 'restoredArchive': restored, 'finalArchive': final_archive,
                         'finalNativeState': final_state,
                         'import': imported, 'reimport': reimported, 'pullPolicyNever': 'passed',
                         'oldLogOracleFalseNegativeReproduced': extra_alias, 'invalidArchive': negative,
                         'verifierSha256': hashlib.sha256((root / 'scripts/gitops/import_proof.py').read_bytes()).hexdigest(),
                         'testSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
                if directory := os.environ.get('VIDEOQ_K3S_PROOF_DIR'):
                    target = Path(directory)
                    target.mkdir(parents=True, exist_ok=True)
                    (target / (('additional-' if extra_alias else 'canonical-') + uuid.uuid4().hex + '.json')).write_text(json.dumps(proof, indent=2) + '\n')
                print(native_import_diagnostics(name), flush=True)
            except BaseException:
                if created:
                    print(native_import_diagnostics(name), flush=True)
                raise
            finally:
                if created: command('docker', 'rm', '-f', '-v', name)


if __name__ == '__main__': unittest.main()
