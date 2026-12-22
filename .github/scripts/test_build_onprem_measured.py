import copy
import importlib.util
import json
from pathlib import Path
import unittest
import tempfile
import subprocess
import textwrap
import io
import hashlib
import tarfile
import sys
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('measured', Path(__file__).with_name('build-onprem-measured.py'))
measured = importlib.util.module_from_spec(spec)
spec.loader.exec_module(measured)


class ResourceProtocolTest(unittest.TestCase):
    def test_ordinary_cache_use_keeps_all_builds_and_audit_without_comparison_builds(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with patch.object(sys,'argv',['measured','--builder','owned','--cache-directory',str(root/'cache'),'--verify-cache-import-on-change','--output',str(root/'out')]), patch.object(measured.subprocess,'check_output',return_value='a'*40), patch.object(measured,'checkout_epoch',return_value='200'), patch.object(measured,'resources',return_value={}), patch.object(measured,'verify_cache',return_value={}), patch.object(measured,'build',side_effect=lambda role,*a: {'component':role,'exitCode':0,'imageId':role}) as build, patch.object(measured,'inspect_exported_cache',return_value={'privateSignerEntries':0}) as audit, patch.object(measured,'comparison_changed',return_value=False), patch.object(measured,'verify_imported_images') as imported, patch.object(measured,'verify_cross_commit') as cross, patch('builtins.print'):
                measured.main()
            self.assertEqual([call.args[0] for call in build.call_args_list], list(measured.COMPONENTS))
            audit.assert_called_once()
            imported.assert_not_called()
            cross.assert_not_called()
            self.assertFalse(json.loads((root/'out/result.json').read_text())['comparisonPolicy']['executed'])

    def test_compiler_receipt_excludes_dependency_curl_and_rejects_duplicate_body(self):
        # The two real worker vertices from the failed 8253 receipt, reduced to
        # their command boundaries. Dependency installation is not compilation.
        text = '#12 [ffmpeg-build 2/3] RUN apk add --no-cache build-base curl\n#12 CACHED\n#20 [ffmpeg-build 3/3] RUN curl -fsSL https://ffmpeg.org/releases/ffmpeg.tar.xz\n#20 CACHED\n'
        self.assertEqual(measured.compiler_vertex(text, 'worker'), '20')
        with self.assertRaises(ValueError):
            measured.compiler_vertex(text + '#21 [ffmpeg-build 3/3] RUN curl -fsSL x\n#21 CACHED\n', 'worker')
        compiled = '#28 [openssl-security 3/3] RUN cd /build/openssl     && abuild-keygen -a -n\n#28 DONE 12s\n'
        self.assertEqual(measured.compiler_vertex(compiled, 'api', cached=False), '28')
        with self.assertRaises(ValueError): measured.compiler_vertex(compiled, 'api')
        with self.assertRaises(ValueError): measured.compiler_vertex(text.split('#20')[0], 'worker')

    def test_comparison_scope_errors_fail_closed(self):
        for code, expected in [(0, False), (1, True), (128, None)]:
            with self.subTest(code=code), patch.object(measured.subprocess, 'run', return_value=type('Result', (), {'returncode':code})()) as run:
                if expected is None:
                    with self.assertRaises(ValueError): measured.comparison_changed()
                else: self.assertEqual(measured.comparison_changed(), expected)
                self.assertEqual(run.call_args.args[0][:6], ['git','diff','--quiet','HEAD^1','HEAD','--'])
                self.assertIn('apps/security', run.call_args.args[0])

    def test_compiler_reference_binds_real_ancestor_epoch_and_exact_inputs(self):
        projection = '100644 blob ' + 'c'*40 + '\tapps/security/openssl/APKBUILD\n'
        source, parent = 'a'*40, 'b'*40
        def git(command, **kwargs):
            if command[1] == 'ls-tree': return projection
            if command[1] == 'status': return ''
            if command[1] == 'ls-files': return ''
            if command[1] == 'rev-list': return source+'\n'+parent+'\n'
            if command[1] == 'show': return '100\n'
            raise AssertionError(command)
        with patch.object(measured.subprocess, 'check_output', side_effect=git):
            reference = measured.compiler_reference(source, '200')
            self.assertEqual(reference['source'], parent)
            self.assertEqual(reference['sourceDateEpoch'], '100')
            self.assertIsNone(measured.compiler_reference(source, '100'))
        def dirty(command, **kwargs):
            return ' M apps/api/Dockerfile\n' if command[1] == 'status' else git(command, **kwargs)
        with patch.object(measured.subprocess,'check_output',side_effect=dirty), self.assertRaisesRegex(ValueError,'trusted checkout'):
            measured.compiler_reference(source, '200')
        def ignored(command, **kwargs):
            return 'apps/security/openssl/private.ignored\n' if command[1] == 'ls-files' else git(command, **kwargs)
        with patch.object(measured.subprocess,'check_output',side_effect=ignored), self.assertRaisesRegex(ValueError,'trusted checkout'):
            measured.compiler_reference(source, '200')
        def changed(command, **kwargs):
            if command[1] == 'ls-tree' and command[3] == parent: return projection.replace('c'*40,'d'*40)
            return git(command, **kwargs)
        with patch.object(measured.subprocess,'check_output',side_effect=changed):
            self.assertIsNone(measured.compiler_reference(source, '200'))

    def test_cross_commit_controls_keep_identity_audit_and_actual_changed_input(self):
        for mutation in ['none', 'identity', 'negative-network', 'negative-success']:
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                snapshots = iter(['same-api', 'changed' if mutation=='identity' else 'same-api', 'same-web', 'same-web'])
                calls = []
                def run(command, **kwargs):
                    calls.append(command)
                    if command[:3] == ['docker','buildx','build']:
                        context = Path(command[-1])
                        negative = context.name == 'changed'
                        if negative:
                            self.assertIn('exit 91', (context/'apps/security/openssl/APKBUILD').read_text())
                            self.assertNotIn('--cache-to', command)
                            receipt = '#28 [openssl-security 3/3] RUN cd /build/openssl     && abuild-keygen -a -n\n'
                            if mutation != 'negative-network': receipt += '#28 0.3 Item70 changed compiler input control\n#28 ERROR: deliberate failure\n'
                        else:
                            self.assertEqual(command[command.index('--target')+1], 'openssl-security')
                            self.assertIn('SOURCE_DATE_EPOCH=100', command)
                            target = command[command.index('--cache-to')+1].split('dest=')[1].split(',')[0]
                            Path(target).mkdir(parents=True)
                            receipt = '#28 [openssl-security 3/3] RUN cd /build/openssl     && abuild-keygen -a -n\n#28 CACHED\n'
                        kwargs['stdout'].write(receipt)
                        return type('Result', (), {'returncode':0 if not negative or mutation=='negative-success' else 1})()
                    return type('Result', (), {'returncode':0})()
                with patch.object(measured,'compiler_reference',return_value={'source':'b'*40,'sourceDateEpoch':'100'}), patch.object(measured.subprocess,'run',side_effect=run), patch.object(measured,'public_image_snapshot',side_effect=lambda tag: {'id':next(snapshots)}), patch.object(measured,'inspect_exported_cache',return_value={'privateSignerEntries':0}) as audit:
                    if mutation == 'none':
                        result = measured.verify_cross_commit(root/'proof',root/'cache','a'*40,'200')
                        self.assertEqual(result['status'],'passed')
                        self.assertTrue(result['changedInput']['invalidated'])
                        self.assertEqual(audit.call_args.args[1], ('api','web'))
                    else:
                        with self.assertRaises(ValueError): measured.verify_cross_commit(root/'proof',root/'cache','a'*40,'200')
                    created = [c[4] for c in calls if c[:3] == ['docker','buildx','create']]
                    removed = [c[3] for c in calls if c[:3] == ['docker','buildx','rm']]
                    self.assertEqual(created, removed)

    def test_failed_verification_keeps_primary_inventory_timing_and_noncache_has_no_epoch(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            with patch.object(sys,'argv',['measured','--builder','owned','--cache-directory',str(root/'cache'),'--verify-cache-import','--output',str(root/'out')]), patch.object(measured.subprocess,'check_output',return_value='a'*40), patch.object(measured,'checkout_epoch',return_value='1796112000'), patch.object(measured,'resources',return_value={}), patch.object(measured,'verify_cache',return_value={}), patch.object(measured,'build',side_effect=lambda role,*a: {'component':role,'exitCode':0,'imageId':role}), patch.object(measured,'inspect_exported_cache',return_value={'api':{'privateSignerEntries':0}}), patch.object(measured,'verify_imported_images',side_effect=ValueError('identity mismatch')), self.assertRaisesRegex(ValueError,'identity mismatch'):
                measured.main()
            saved=json.loads((root/'out/result.json').read_text())
            self.assertEqual(len(saved['components']),3)
            self.assertTrue(saved['cacheVerificationFailed'])
            self.assertEqual(saved['cacheInventory']['api']['privateSignerEntries'],0)
            self.assertIn('cacheVerificationSeconds',saved)
            with patch.object(measured.subprocess,'run',return_value=type('Result',(),{'returncode':7})()) as execute, patch.object(measured,'checkout_epoch') as epoch, patch.object(measured,'public_image_snapshot') as snapshot:
                measured.build('api',root)
                self.assertNotIn('--build-arg',execute.call_args.args[0])
                epoch.assert_not_called();snapshot.assert_not_called()

    def test_checkout_epoch_is_exact_and_snapshot_excludes_secret_fields(self):
        source='a'*40
        with patch.dict(measured.os.environ, {'GITHUB_SHA':source}), patch.object(measured.subprocess,'check_output',return_value='1796112000\n') as execute:
            self.assertEqual(measured.checkout_epoch(source),'1796112000')
            self.assertEqual(execute.call_args.args[0],['git','show','-s','--format=%ct',source])
        for sha, epoch, env in [('bad','1',source),(source,'invalid',source),(source,'1','b'*40)]:
            with self.subTest(sha=sha,epoch=epoch,env=env), patch.dict(measured.os.environ,{'GITHUB_SHA':env}), patch.object(measured.subprocess,'check_output',return_value=epoch), self.assertRaises(ValueError):
                measured.checkout_epoch(sha)
        raw={'Id':'sha256:test','Created':'2026-12-01T00:00:00Z','Os':'linux','Architecture':'amd64',
            'Config':{'Env':['SECRET=synthetic-secret'],'Labels':{'credential':'synthetic-secret'}},
            'RootFS':{'Type':'layers','Layers':['sha256:layer'],'Unknown':'synthetic-secret'}}
        history={'ID':'sha256:layer','CreatedAt':'2026-12-01','Size':'1B','CreatedBy':'synthetic-secret','Comment':'synthetic-secret'}
        with patch.object(measured.subprocess,'check_output',side_effect=[json.dumps([raw]),json.dumps(history)]) as execute:
            result=measured.public_image_snapshot('fixed-tag')
            self.assertNotIn('synthetic-secret',json.dumps(result))
            self.assertEqual(result['rootfs'],{'Type':'layers','Layers':['sha256:layer']})
            self.assertEqual(result['history'][0]['createdBySha256'],hashlib.sha256(b'synthetic-secret').hexdigest())
            self.assertTrue(all(call.kwargs['stderr']==subprocess.DEVNULL for call in execute.call_args_list))

    def test_export_inventory_reads_actual_layers_and_rejects_signer_unknown_and_bad_digest(self):
        for mutation in ['none','private','unknown','digest']:
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as directory:
                root=Path(directory)
                for component in measured.COMPONENTS:
                    blobs=root/component/'blobs/sha256';blobs.mkdir(parents=True)
                    data=io.BytesIO()
                    with tarfile.open(fileobj=data,mode='w:gz') as archive:
                        entries={'security-packages/public.pub':b'public'}
                        if mutation=='private' and component=='api': entries['root/.abuild/generated.rsa']=b'synthetic-private-signer'
                        for name,content in entries.items():
                            member=tarfile.TarInfo(name);member.size=len(content);archive.addfile(member,io.BytesIO(content))
                    body=data.getvalue()
                    if mutation=='unknown' and component=='api': body=b'unknown synthetic blob'
                    digest=hashlib.sha256(body).hexdigest()
                    if mutation=='digest' and component=='api': digest='a'*64
                    (blobs/digest).write_bytes(body)
                    metadata=b'{"schemaVersion":2}';(blobs/hashlib.sha256(metadata).hexdigest()).write_bytes(metadata)
                if mutation=='none':
                    result=measured.inspect_exported_cache(root)
                    self.assertEqual(set(result),set(measured.COMPONENTS))
                    self.assertTrue(all(row['layers']==1 and row['privateSignerEntries']==0 for row in result.values()))
                else:
                    with self.assertRaises(ValueError) as error: measured.inspect_exported_cache(root)
                    self.assertNotIn('synthetic-private-signer',str(error.exception))

    def test_fresh_import_uses_real_compiler_receipts_and_cleans_its_builder_on_failure(self):
        expected={component:component+'-image' for component in measured.COMPONENTS}
        for mutation in ['none','image','compiled','duplicate','failed']:
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as directory:
                def build(component,output,*args,**kwargs):
                    self.assertEqual(kwargs['source_epoch'],'1796112000')
                    stage='ffmpeg-build' if component=='worker' else 'openssl-security'
                    command='curl' if component=='worker' else 'abuild-keygen'
                    receipt=f'#7 [{stage} 4/4] RUN {command}\n#7 CACHED\n'
                    if mutation=='compiled' and component=='api': receipt=receipt.replace('CACHED','DONE 300s')
                    if mutation=='duplicate' and component=='api': receipt+=receipt.replace('#7','#8')
                    (output/f'{component}.log').write_text(receipt)
                    return {'component':component,'exitCode':1 if mutation=='failed' else 0,'imageId':'changed' if mutation=='image' else expected[component]}
                with patch.object(measured,'build',side_effect=build), patch.object(measured.subprocess,'run') as execute:
                    if mutation=='none':
                        result=measured.verify_imported_images(Path(directory)/'proof',Path(directory)/'cache',expected,'1796112000')
                        self.assertEqual(len(result['components']),3)
                    else:
                        with self.assertRaises(ValueError): measured.verify_imported_images(Path(directory)/'proof',Path(directory)/'cache',expected,'1796112000')
                    self.assertIn('image='+measured.CONTROLLED_BUILDKIT_IMAGE,execute.call_args_list[0].args[0])
                    self.assertEqual(execute.call_args_list[-1].args[0][:3],['docker','buildx','rm'])

    def test_actual_workflow_rejects_primary_prefix_and_cleans_unidentified_partial_restore(self):
        workflow=(Path(__file__).parents[1]/'workflows/onprem-validation.yml').read_text()
        step=workflow.split('- name: Require exact cache identity or an empty cold build',1)[1].split('      - uses:',1)[0]
        script=textwrap.dedent(step.split('        run: |\n',1)[1])
        for expected,matched,ok,retained in [('daily-hash','daily-hash',True,True),('daily-hash','',True,False),('daily-hash','daily-hash-suffix',False,True),('','',False,True)]:
            with self.subTest(expected=expected,matched=matched), tempfile.TemporaryDirectory() as directory:
                cache=Path(directory)/'onprem-build-cache';cache.mkdir(); index=cache/'index.json';index.write_text('partial-or-complete')
                result=subprocess.run(['/bin/bash','-e','-c',script],env={'EXPECTED_CACHE_KEY':expected,'RESTORED_CACHE_KEY':matched,'RUNNER_TEMP':directory},capture_output=True)
                self.assertEqual(result.returncode==0,ok)
                self.assertEqual(index.exists(),retained)

    def test_official_graph_has_no_private_signer_or_compiler_claim(self):
        self.assertTrue(measured.official_openssl())
        with tempfile.TemporaryDirectory() as directory:
            result = measured.verify_cross_commit(Path(directory)/'proof', None, 'a'*40, '200', official_packages=True)
            self.assertEqual(result['status'], 'not-applicable')
            self.assertIn('no compiler reuse', result['reason'])
        with patch.object(Path, 'read_text', return_value="'libssl3=3.5.10-r0' 'libcrypto3=3.5.10-r0' abuild-keygen"):
            self.assertFalse(measured.official_openssl())
        with patch.object(Path, 'read_text', return_value="'libssl3=3.5.9-r0'"):
            self.assertFalse(measured.official_openssl())

    def test_official_import_still_requires_identical_images_and_worker_compiler(self):
        expected = {component: component + '-image' for component in measured.COMPONENTS}
        for mutation in ['none', 'image', 'worker-compiled']:
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as directory:
                def build(component, output, *args, **kwargs):
                    receipt = '#7 [ffmpeg-build 3/3] RUN curl x\n#7 CACHED\n' if component == 'worker' else ''
                    if mutation == 'worker-compiled':
                        receipt = receipt.replace('CACHED', 'DONE 300s')
                    (output / f'{component}.log').write_text(receipt)
                    return {'component': component, 'exitCode': 0,
                        'imageId': 'changed' if mutation == 'image' else expected[component]}
                with patch.object(measured, 'build', side_effect=build), patch.object(measured.subprocess, 'run'):
                    if mutation == 'none':
                        result = measured.verify_imported_images(Path(directory)/'proof', None, expected, '200', official_packages=True)
                        self.assertEqual(result['components'][0]['opensslSource'], 'official-signed-packages')
                    else:
                        with self.assertRaises(ValueError):
                            measured.verify_imported_images(Path(directory)/'proof', None, expected, '200', official_packages=True)

    def test_workflow_cache_is_daily_exact_and_only_main_can_publish_after_validation(self):
        workflow = Path(__file__).parents[1]/'workflows/onprem-validation.yml'
        text = workflow.read_text()
        self.assertIn('$(date -u +%F)-$INPUTS_HASH', text)
        self.assertNotIn('restore-keys:', text)
        self.assertIn("version: v0.39.1\n          buildkitd-flags: ''", text)
        self.assertIn("hashFiles('apps/api/Dockerfile', 'apps/web/Dockerfile', 'apps/worker/Dockerfile.onprem', 'apps/security/**', 'package-lock.json', 'apps/worker/uv.lock', '.github/runtime-versions.json'", text)
        save = text.split('- uses: actions/cache/save@', 1)[1].split('\n  whisper-nvidia-image:', 1)[0]
        self.assertIn("if: ${{ success() && github.event_name == 'push' && github.ref == 'refs/heads/main' && github.repository == 'videoq-jp/videoq' }}", save)
        self.assertIn('key: ${{ steps.image-cache-key.outputs.key }}', save)
        self.assertGreater(text.index('- uses: actions/cache/save@'), text.index('Retain real CPU source-build evidence'))

    def test_cache_import_requires_exact_index_and_export_is_component_isolated(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            cold = measured.cache_arguments('api', root)
            self.assertEqual(cold, ['--cache-to', f'type=local,dest={root}/api-next,mode=max'])
            (root/'api').mkdir()
            (root/'api/index.json').write_text('{}')
            self.assertEqual(measured.cache_arguments('api', root), [
                '--cache-from', f'type=local,src={root}/api', *cold])
            self.assertNotIn('--cache-from', measured.cache_arguments('web', root))
            (root/'api-next').mkdir()
            with self.assertRaisesRegex(ValueError, 'fresh directory'):
                measured.cache_arguments('api', root)
            with self.assertRaises(ValueError): measured.cache_arguments('../other', root)
            with self.assertRaises(ValueError): measured.cache_arguments('api', root/'comma,path')
        self.assertEqual(measured.cache_arguments('api', None), [])

    def test_failed_build_never_replaces_imported_cache_or_reports_image_identity(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); output=root/'logs'; output.mkdir()
            old=root/'cache/api'; old.mkdir(parents=True); (old/'index.json').write_text('old')
            with patch.object(measured.subprocess, 'run', return_value=type('Result', (), {'returncode': 7})()), patch.object(measured.subprocess, 'check_output') as inspect:
                result=measured.build('api', output, 'builder', cache_directory=root/'cache',source_epoch='1')
            self.assertEqual(result['exitCode'], 7)
            self.assertIsNone(result['imageId']); inspect.assert_not_called()
            self.assertEqual((old/'index.json').read_text(), 'old')

    def test_success_requires_export_index_and_replaces_cache_for_next_build(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); output=root/'logs'; output.mkdir(); cache=root/'cache'
            def build(command, **kwargs):
                self.assertIn('--load', command)
                self.assertIn('SOURCE_DATE_EPOCH=1',command)
                target=cache/'api-next'; target.mkdir(parents=True)
                (target/'index.json').write_text('new')
                return type('Result', (), {'returncode': 0})()
            with patch.object(measured.subprocess, 'run', side_effect=build), patch.object(measured.subprocess, 'check_output', return_value='sha256:test\n'), patch.object(measured,'public_image_snapshot',return_value={'id':'sha256:test'}):
                result=measured.build('api', output, 'builder', cache_directory=cache,source_epoch='1')
            self.assertEqual(result['imageId'], 'sha256:test')
            self.assertEqual((cache/'api/index.json').read_text(), 'new')
            self.assertFalse((cache/'api-next').exists())
            with patch.object(measured.subprocess, 'run', return_value=type('Result', (), {'returncode': 0})()), patch.object(measured.subprocess, 'check_output', return_value='sha256:test\n'), patch.object(measured,'public_image_snapshot',return_value={'id':'sha256:test'}), self.assertRaisesRegex(ValueError, 'export its cache index'):
                measured.build('api', output, 'builder', cache_directory=cache,source_epoch='1')
            saved=json.loads((output/'api.json').read_text())
            self.assertEqual(saved['imageId'],'sha256:test')
            self.assertEqual(saved['sourceDateEpoch'],'1')

    def fixture(self):
        builder = {'Name': 'owned', 'Driver': 'docker-container', 'Nodes': [{'Name': 'owned0', 'Status': 'running', 'Version': 'v0.35.1', 'Endpoint': 'unix:///var/run/docker.sock'}]}
        context = {'Name': 'default', 'Endpoints': {'docker': {'Host': 'unix:///var/run/docker.sock'}}}
        container = {'Id': 'a' * 64, 'Name': '/buildx_buildkit_owned0', 'Config': {'Image': measured.CONTROLLED_BUILDKIT_IMAGE}, 'State': {'Running': True, 'Pid':123}, 'HostConfig': {'CpuPeriod': 100000, 'CpuQuota': 400000, 'Memory': 8 * 1024**3, 'MemorySwap': 8 * 1024**3, 'CpusetCpus': ''}}
        return builder, context, container

    def check(self, fixture):
        b,c,i=fixture
        with patch.object(measured.Path, 'read_text', return_value='test-boot-id'), patch.dict(measured.os.environ, {}, clear=True), patch.object(measured, 'host_cpu_envelope', return_value=({0,1,2,3},None)), patch.object(measured, 'builder_cgroup_envelope',return_value={'cpuQuotaCpus':4,'memoryMaxBytes':8*1024**3,'membership':'/docker/'+'a'*64}), patch.object(measured.subprocess, 'check_output', side_effect=[json.dumps(b),json.dumps([c]),json.dumps([i]), 'test-boot-id', 'Cpus_allowed_list: 0-3\n', '400000 100000\n8589934592\n0\n']) as execute:
            result = measured.inspect_builder_limits('owned', 4, 8 * 1024**3)
            self.assertEqual(execute.call_args_list[2].args[0], ['docker','container','inspect','buildx_buildkit_owned0'])
            return result

    def test_effective_limits_bound_to_selected_local_single_node(self):
        self.assertEqual(self.check(self.fixture())['node'], 'owned0')
        for control in ['wrong-builder','wrong-driver','multi-node','remote-endpoint','wrong-container','wrong-image','stopped','cpu-period','cpu-quota','memory','swap','cpuset-one','cpuset-range']:
            b,c,i=copy.deepcopy(self.fixture())
            if control=='wrong-builder': b['Name']='unbounded'
            if control=='wrong-driver': b['Driver']='docker'
            if control=='multi-node': b['Nodes'].append(copy.deepcopy(b['Nodes'][0]))
            if control=='remote-endpoint': b['Nodes'][0]['Endpoint']='tcp://other:2375'
            if control=='wrong-container': i['Name']='/unrelated-limited-container'
            if control=='wrong-image': i['Config']['Image']='moby/buildkit:latest'
            if control=='stopped': i['State']['Running']=False
            if control=='cpu-period': i['HostConfig']['CpuPeriod']=0
            if control=='cpu-quota': i['HostConfig']['CpuQuota']=200000
            if control=='memory': i['HostConfig']['Memory']=16*1024**3
            if control=='swap': i['HostConfig']['MemorySwap']=-1
            if control=='cpuset-one': i['HostConfig']['CpusetCpus']='0'
            if control=='cpuset-range': i['HostConfig']['CpusetCpus']='0-2'
            with self.subTest(control=control), self.assertRaises(ValueError): self.check((b,c,i))

    def test_inherited_host_quota_and_actual_container_affinity(self):
        b,c,i=self.fixture()
        for host,affinity,cgroup in [(({0,1,2,3},2),'0-3','400000 100000\n8589934592\n0\n'), (({0,1},None),'0-3','400000 100000\n8589934592\n0\n'), (({0,1,2,3},None),'0','400000 100000\n8589934592\n0\n'), (({0,1,2,3},None),'0-3','200000 100000\n8589934592\n0\n')]:
            with patch.object(measured.Path, 'read_text', return_value='test-boot-id'), patch.dict(measured.os.environ, {}, clear=True), patch.object(measured,'host_cpu_envelope',return_value=host), patch.object(measured,'builder_cgroup_envelope',return_value={'cpuQuotaCpus':4,'memoryMaxBytes':8*1024**3,'membership':'/docker/'+'a'*64}), patch.object(measured.subprocess,'check_output',side_effect=[json.dumps(b),json.dumps([c]),json.dumps([i]),'test-boot-id','Cpus_allowed_list: '+affinity+'\n',cgroup]), self.assertRaises(ValueError):
                measured.inspect_builder_limits('owned',4,8*1024**3)
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); (root/'cpu.max').write_text('max 100000')
            (root/'parent/child').mkdir(parents=True)
            (root/'parent/cpu.max').write_text('200000 100000')
            (root/'parent/child/cpu.max').write_text('max 100000')
            member=root/'membership'; member.write_text('0::/parent/child\n')
            with patch.object(measured.os,'sched_getaffinity',return_value={0,1,2,3},create=True):
                self.assertEqual(measured.host_cpu_envelope(root,member),({0,1,2,3},2.0))

    def test_actual_builder_ancestors_distinct_from_runner_are_enforced(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); group=root/'cgroup'; proc=root/'proc'
            (group/'runner').mkdir(parents=True); (group/('docker/'+'a'*64)).mkdir(parents=True)
            (group/'runner/cpu.max').write_text('max 100000')
            (group/'docker/cpu.max').write_text('200000 100000')
            (group/'docker/memory.max').write_text(str(4*1024**3))
            (group/('docker/'+'a'*64)/'cpu.max').write_text('400000 100000')
            (group/('docker/'+'a'*64)/'memory.max').write_text(str(8*1024**3))
            (proc/'123').mkdir(parents=True); (proc/'123/cgroup').write_text('0::/docker/'+'a'*64+'\n')
            limits=measured.builder_cgroup_envelope(123,proc,group)
            self.assertEqual(limits['cpuQuotaCpus'],2)
            self.assertEqual(limits['memoryMaxBytes'],4*1024**3)
            b,c,i=self.fixture()
            with patch.object(measured.Path,'read_text',return_value='test-boot-id'), patch.dict(measured.os.environ,{},clear=True), patch.object(measured,'host_cpu_envelope',return_value=({0,1,2,3},None)), patch.object(measured,'builder_cgroup_envelope',return_value=limits), patch.object(measured.subprocess,'check_output',side_effect=[json.dumps(b),json.dumps([c]),json.dumps([i]),'test-boot-id']), self.assertRaisesRegex(ValueError,'Host PID membership|Actual builder ancestor'):
                measured.inspect_builder_limits('owned',4,8*1024**3)

    def test_uncertain_daemon_kernel_or_pid_namespace_cannot_claim_host_limits(self):
        b,c,i=self.fixture()
        for membership,boot in [('/docker/unrelated','test-boot-id'),('/docker/'+'a'*64,'other-kernel')]:
            with patch.object(measured.Path,'read_text',return_value='test-boot-id'), patch.dict(measured.os.environ,{},clear=True), patch.object(measured,'host_cpu_envelope',return_value=({0,1,2,3},None)), patch.object(measured,'builder_cgroup_envelope',return_value={'cpuQuotaCpus':4,'memoryMaxBytes':8*1024**3,'membership':membership}), patch.object(measured.subprocess,'check_output',side_effect=[json.dumps(b),json.dumps([c]),json.dumps([i]),boot]), self.assertRaisesRegex(ValueError,'Host PID membership|measured Linux kernel'):
                measured.inspect_builder_limits('owned',4,8*1024**3)
