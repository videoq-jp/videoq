import copy
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

PATH = Path(__file__).resolve().parents[2] / 'apps/inference/llamacpp/verify_runtime.py'
spec = importlib.util.spec_from_file_location('llamacpp_runtime', PATH)
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)


class NativeLlamacpp(unittest.TestCase):
    def model(self, content=b'pinned fixture bytes'):
        return {'modelRepo': 'example/model', 'modelRevision': 'a' * 40, 'modelFile': 'fixture.gguf',
                'modelSha256': hashlib.sha256(content).hexdigest()}

    def test_native_architecture_aliases_and_unsupported_platforms(self):
        for value in ['x86_64', 'amd64']:
            self.assertEqual(runtime.native_architecture(value), 'amd64')
        for value in ['aarch64', 'arm64']:
            self.assertEqual(runtime.native_architecture(value), 'arm64')
        with self.assertRaisesRegex(RuntimeError, 'Unsupported native Docker architecture'):
            runtime.native_architecture('s390x')

    def test_cached_models_are_always_hashed_and_corruption_cannot_trigger_an_unreviewed_replacement(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(runtime.urllib.request, 'urlopen') as download:
            cache = Path(directory)
            model = self.model()
            path = cache / model['modelRevision'] / model['modelFile']
            path.parent.mkdir(); path.write_bytes(b'pinned fixture bytes')
            self.assertEqual(runtime.verified_model(model, cache)['sha256'], model['modelSha256'])
            path.write_bytes(b'corrupted')
            with self.assertRaisesRegex(RuntimeError, 'Cached model checksum mismatch'):
                runtime.verified_model(model, cache)
            download.assert_not_called()

    def test_only_immutable_safe_model_paths_are_accepted_before_network_access(self):
        for key, value in [('modelFile', '../fixture.gguf'), ('modelRevision', 'main'),
                           ('modelRepo', 'https://other.example/model'), ('modelSha256', 'not-a-digest')]:
            with self.subTest(key=key), tempfile.TemporaryDirectory() as directory, patch.object(runtime.urllib.request, 'urlopen') as download:
                model = self.model(); model[key] = value
                with self.assertRaisesRegex(RuntimeError, 'Invalid pinned model identity'):
                    runtime.verified_model(model, Path(directory))
                download.assert_not_called()

    def test_downloads_are_pinned_and_atomic_and_bad_bytes_leave_no_completed_model(self):
        for correct in [True, False]:
            with self.subTest(correct=correct), tempfile.TemporaryDirectory() as directory:
                model = self.model(); cache = Path(directory)
                with patch.object(runtime.urllib.request, 'urlopen', return_value=io.BytesIO(b'pinned fixture bytes' if correct else b'bad')) as download:
                    if correct:
                        runtime.verified_model(model, cache)
                    else:
                        with self.assertRaisesRegex(RuntimeError, 'Downloaded model checksum mismatch'):
                            runtime.verified_model(model, cache)
                    self.assertEqual(download.call_args.args[0], 'https://huggingface.co/example/model/resolve/' + 'a' * 40 + '/fixture.gguf')
                self.assertEqual((cache / model['modelRevision'] / model['modelFile']).exists(), correct)
                self.assertEqual(list(cache.rglob('*.part')), [])

    def test_chat_requires_actual_normal_and_streamed_answers_and_terminal_event(self):
        response = {'choices': [{'message': {'content': '確認完了。'}}]}
        stream = 'data: ' + json.dumps({'choices': [{'delta': {'content': '確認完了。'}}]}) + '\n\ndata: [DONE]\n\n'
        self.assertTrue(runtime.check_chat(response, stream)['streamDone'])
        for changed_response, changed_stream, message in [
            ({'choices': [{'message': {'content': ''}}]}, stream, 'Native chat response differs'),
            (response, stream.replace('data: [DONE]', ''), 'Missing SSE terminal marker'),
            (response, stream.replace('\\u78ba\\u8a8d\\u5b8c\\u4e86', 'unrelated'), 'Native streamed answer differs'),
        ]:
            with self.subTest(message=message), self.assertRaisesRegex(RuntimeError, message):
                runtime.check_chat(changed_response, changed_stream)

    def test_embedding_checks_dimensions_finite_nonzero_values_and_different_inputs(self):
        valid = {'data': [{'embedding': [1.0] + [0.0] * 1535}, {'embedding': [0.0, 1.0] + [0.0] * 1534}]}
        self.assertEqual(runtime.check_embedding(valid)['dimensions'], [1536, 1536])
        for change in [lambda x: x['data'].pop(), lambda x: x['data'][0]['embedding'].pop(),
                       lambda x: x['data'][0]['embedding'].__setitem__(0, float('nan')),
                       lambda x: x['data'][0].update(embedding=[0.0] * 1536),
                       lambda x: x['data'][1].update(embedding=x['data'][0]['embedding'])]:
            invalid = copy.deepcopy(valid); change(invalid)
            with self.assertRaises(RuntimeError):
                runtime.check_embedding(invalid)

    def test_cross_architecture_emulation_and_unreviewed_images_fail_before_pull(self):
        policy = json.loads(runtime.POLICY.read_text())
        for reviewed in [True, False]:
            with tempfile.TemporaryDirectory() as directory, patch.object(runtime, 'command', return_value='amd64\n') as docker:
                image = policy['image'] if reviewed else 'unreviewed@sha256:' + 'f' * 64
                argv = ['probe', '--image', image, '--architecture', 'arm64', '--model-cache', directory,
                        '--receipt', str(Path(directory) / 'receipt.json')]
                with patch('sys.argv', argv), self.assertRaisesRegex(RuntimeError, 'cannot use cross-architecture emulation' if reviewed else 'Unreviewed llama.cpp image'):
                    runtime.main()
                self.assertEqual(docker.call_count, 1 if reviewed else 0)
                self.assertFalse((Path(directory) / 'receipt.json').exists())

    def test_existing_receipt_cannot_mask_a_failed_recheck(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(runtime, 'command') as docker:
            receipt = Path(directory) / 'receipt.json'; receipt.write_text('{}')
            with patch('sys.argv', ['probe', '--image', 'irrelevant', '--architecture', 'arm64',
                                    '--model-cache', directory, '--receipt', str(receipt)]), self.assertRaisesRegex(RuntimeError, 'fresh runtime receipt'):
                runtime.main()
            docker.assert_not_called()


    def candidate_docker(self, mutate=None):
        policy = json.loads(runtime.POLICY.read_text())
        patched = json.loads(runtime.PATCHED.read_text())
        base_layers = ['sha256:' + c * 64 for c in 'ab']
        state = {
            'base': {'RootFS': {'Layers': list(base_layers)}},
            'image': {'Id': 'sha256:' + 'c' * 64, 'Architecture': 'amd64', 'Os': 'linux',
                      'RootFS': {'Layers': base_layers + ['sha256:' + 'f' * 64]},
                      'Config': {'Entrypoint': policy['imageEntrypoint'], 'Cmd': None, 'OnBuild': None,
                                 'Labels': {'org.opencontainers.image.revision': policy['sourceRevision']}}},
            'packages': dict(patched['requiredOsPackages']), 'present': set()}
        if mutate:
            mutate(state)
        calls = []

        def command(*args, **kwargs):
            calls.append(args)
            if args[:3] == ('docker', 'image', 'inspect'):
                return json.dumps([state['base'] if args[3] == policy['platformImages']['amd64'] else state['image']])
            if '/usr/bin/dpkg-query' in args:
                return ''.join(f'{k} {v}\n' for k, v in sorted(state['packages'].items()))
            return ''

        def run(argv, **kwargs):
            return type('Result', (), {'returncode': 1 if argv[-1] in state['present'] else 0})()
        return policy, patched, state, command, run, calls

    def test_patched_candidate_requires_pinned_base_layers_provenance_dated_fixes_and_no_pebble(self):
        policy, patched, state, command, run, calls = self.candidate_docker()
        with patch.object(runtime, 'command', side_effect=command), patch.object(runtime.subprocess, 'run', side_effect=run):
            result = runtime.verify_candidate('videoq-llamacpp:candidate', 'amd64', policy, state['base'])
        self.assertEqual(result, {'upstream': policy['platformImages']['amd64'], 'ubuntuSnapshot': patched['ubuntuSnapshot'],
                                  'imageId': state['image']['Id'], 'removedPaths': patched['removedPaths'],
                                  'osPackages': patched['requiredOsPackages']})
        self.assertIn(('docker', 'pull', '--platform', 'linux/amd64', policy['platformImages']['amd64']), calls)
        mutations = {
            'not built on the pinned upstream': lambda s: s['image']['RootFS'].update(Layers=['sha256:' + 'e' * 64, 'sha256:' + 'f' * 64]),
            'not built on the pinned upstream ': lambda s: s['image']['RootFS'].update(Layers=list(s['base']['RootFS']['Layers'])),
            'provenance differs': lambda s: s['image']['Config']['Labels'].update({'org.opencontainers.image.revision': 'other'}),
            'provenance differs ': lambda s: s['image']['Config'].update(Cmd=['--help']),
            'Removed path still present': lambda s: s['present'].add('/usr/bin/pebble'),
            'OS packages differ': lambda s: s['packages'].update(libc6='2.43-2ubuntu2.7'),
        }
        for message, mutate in mutations.items():
            policy, patched, state, command, run, calls = self.candidate_docker(mutate)
            with self.subTest(message=message), patch.object(runtime, 'command', side_effect=command), \
                    patch.object(runtime.subprocess, 'run', side_effect=run), self.assertRaisesRegex(RuntimeError, message.strip()):
                runtime.verify_candidate('videoq-llamacpp:candidate', 'amd64', policy, state['base'])
        policy, patched, state, command, run, calls = self.candidate_docker()
        with patch.object(runtime, 'command', side_effect=command), patch.object(runtime.subprocess, 'run', side_effect=run), \
                self.assertRaisesRegex(RuntimeError, 'differs from the reviewed multi-platform image'):
            runtime.verify_candidate('videoq-llamacpp:candidate', 'amd64', policy, {'RootFS': {'Layers': ['sha256:' + '0' * 64]}})

if __name__ == '__main__':
    unittest.main()
