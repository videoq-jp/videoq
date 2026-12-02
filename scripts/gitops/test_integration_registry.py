import contextlib
import io
import json
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

from integration_registry import (CACHE_HOSTS_DIRECTORY, acquisition_reference, bootstrap_pull_arguments,
                                  configure_node_cache, run_captured)


class IntegrationRegistryTests(unittest.TestCase):
    digest = 'sha256:' + 'a' * 64

    def test_quota_fallback_binds_raw_manifest_and_retries_once(self):
        manifest = b'{"schemaVersion":2}'
        digest = hashlib.sha256(manifest).hexdigest()
        for path in ('library/registry', 'rancher/k3s'):
            image = 'mirror.gcr.io/' + path + '@sha256:' + digest
            args = ['docker', 'run', '-d', '--name', 'fixture', image]
            error = subprocess.CalledProcessError(125, args, stderr="Unable to find image '" + image + "' locally\ntoomanyrequests: Quota exceeded")
            run = Mock(side_effect=[error, subprocess.CompletedProcess([], 0, stdout=manifest),
                                    subprocess.CompletedProcess([], 0, stdout='container\n')])
            with patch.dict(os.environ, VIDEOQ_TEST_DOCKER_HUB_CACHE='1'), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(run_captured(run, args, check=True, text=True, capture_output=True), 'container')
            self.assertEqual(run.call_count, 3)
            self.assertEqual(run.call_args_list[1].args[0], ['docker', 'buildx', 'imagetools', 'inspect', image.replace('mirror.gcr.io/', 'docker.io/'), '--raw'])
            self.assertEqual(run.call_args_list[2].args[0], args[:-1] + [image.replace('mirror.gcr.io/', 'docker.io/')])

    def test_fallback_rejects_untrusted_failures_and_manifest_mismatch(self):
        image = 'mirror.gcr.io/library/registry@' + self.digest
        base = "Unable to find image '" + image + "' locally\ntoomanyrequests: Quota exceeded"
        cases = [(image, base, 125), (image, base + ' unauthorized', 125),
                 (image, base.replace('Quota exceeded', 'network timeout'), 125), (image, base, 1),
                 (image.replace('mirror.gcr.io', 'evil.example'), base, 125),
                 (image.split('@')[0] + ':latest', base, 125),
                 (image.replace('library/registry', 'other/image'), base, 125),
                 ('evil.example/' + image, base, 125),
                 (image.replace('mirror.gcr.io/', 'mirror.gcr.io/evil/docker.io/'), base, 125),
                 (image + '/docker.io/', base, 125)]
        for index, (ref, stderr, code) in enumerate(cases):
            args = ['docker', 'run', ref]
            error = subprocess.CalledProcessError(code, args, stderr=stderr)
            run = Mock(side_effect=[error, subprocess.CompletedProcess([], 0, stdout=b'wrong manifest')])
            with self.subTest(index=index), patch.dict(os.environ, VIDEOQ_TEST_DOCKER_HUB_CACHE='1'), contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaises(ValueError if index == 0 else subprocess.CalledProcessError):
                    run_captured(run, args, check=True)
            self.assertEqual(run.call_count, 2 if index == 0 else 1)

    def test_origin_failure_is_not_retried(self):
        raw = b'{}'; digest = hashlib.sha256(raw).hexdigest()
        image = 'mirror.gcr.io/library/registry@sha256:' + digest
        args = ['docker', 'run', image]
        error = subprocess.CalledProcessError(125, args, stderr="Unable to find image '" + image + "' locally\ntoomanyrequests: Quota exceeded")
        origin_error = subprocess.CalledProcessError(125, [], stderr='origin failure')
        run = Mock(side_effect=[error, subprocess.CompletedProcess([], 0, stdout=raw), origin_error])
        with patch.dict(os.environ, VIDEOQ_TEST_DOCKER_HUB_CACHE='1'), contextlib.redirect_stdout(io.StringIO()), self.assertRaises(subprocess.CalledProcessError) as raised:
            run_captured(run, args)
        self.assertIs(raised.exception, origin_error)
        self.assertEqual(run.call_count, 3)

    def test_cache_preserves_repository_and_digest_for_both_fixture_images(self):
        with patch.dict(os.environ, VIDEOQ_TEST_DOCKER_HUB_CACHE='1'):
            for path in ('docker.io/library/registry', 'rancher/k3s'):
                actual = acquisition_reference(path + '@' + self.digest)
                self.assertEqual(actual, 'mirror.gcr.io/' + path.removeprefix('docker.io/') + '@' + self.digest)
            for invalid in ('registry:latest', 'ghcr.io/library/registry@' + self.digest,
                            'localhost/registry@' + self.digest, 'registry@sha256:abc'):
                with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                    acquisition_reference(invalid)

    def test_disabled_cache_does_not_change_local_operator_commands(self):
        with patch.dict(os.environ, VIDEOQ_TEST_DOCKER_HUB_CACHE='0'):
            image = 'docker.io/library/registry@' + self.digest
            self.assertEqual(acquisition_reference(image), image)
            arguments = ['ctr', 'images', 'pull', '--local', '--platform', 'linux/amd64', image]
            self.assertEqual(bootstrap_pull_arguments(arguments), arguments)
            with tempfile.TemporaryDirectory() as directory:
                configure_node_cache(Path(directory))
                self.assertEqual(list(Path(directory).iterdir()), [])

    def test_ctr_routing_preserves_all_production_arguments_and_has_no_hub_fallback(self):
        with patch.dict(os.environ, VIDEOQ_TEST_DOCKER_HUB_CACHE='1'):
            arguments = ['ctr', 'images', 'pull', '--local', '--platform', 'linux/amd64',
                         'docker.io/library/registry@' + self.digest]
            actual = bootstrap_pull_arguments(arguments)
            self.assertEqual(actual, arguments[:3] + ['--hosts-dir', CACHE_HOSTS_DIRECTORY] + arguments[3:])
            with tempfile.TemporaryDirectory() as directory:
                configure_node_cache(Path(directory))
                self.assertEqual((Path(directory) / 'videoq-test-hosts/docker.io/hosts.toml').read_text(),
                                 'server = "https://mirror.gcr.io"\n')
            with self.assertRaises(ValueError):
                bootstrap_pull_arguments(['ctr', 'images', 'export'])

    def test_captured_failure_retains_cause_but_not_private_inputs(self):
        error = subprocess.CalledProcessError(1, ['command', 'private-argument'], output='Bearer private-token\n',
                stderr='429 Too Many Requests\nhttps://registry.example/v2/?signature=private-value\nAuthorization: private\npassword=private\n')
        run = Mock(side_effect=error)
        output = io.StringIO()
        with contextlib.redirect_stdout(output), self.assertRaises(subprocess.CalledProcessError) as raised:
            run_captured(run, ['command', 'private-argument'], input='private-stdin')
        self.assertIs(raised.exception, error)
        result = json.loads(output.getvalue().split(' ', 1)[1])
        self.assertIn('429 Too Many Requests', result['stderr'])
        self.assertNotIn('private', output.getvalue())
        self.assertIn('?[redacted]', result['stderr'])
        with contextlib.redirect_stdout(io.StringIO()):
            huge = Mock(side_effect=subprocess.CalledProcessError(1, ['command'], stderr='x' * 10000))
            with self.assertRaises(subprocess.CalledProcessError):
                run_captured(huge, ['command'])

    def test_success_does_not_log_command_output(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            self.assertEqual(run_captured(Mock(return_value=subprocess.CompletedProcess([], 0, stdout='ok\n')), []), 'ok')
        self.assertEqual(output.getvalue(), '')
