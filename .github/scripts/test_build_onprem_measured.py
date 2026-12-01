import copy
import importlib.util
import json
from pathlib import Path
import unittest
import tempfile
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('measured', Path(__file__).with_name('build-onprem-measured.py'))
measured = importlib.util.module_from_spec(spec)
spec.loader.exec_module(measured)


class ResourceProtocolTest(unittest.TestCase):
    def test_exported_compiler_layer_removes_private_signer_before_commit(self):
        root=Path(__file__).parents[2]
        blocks=[]
        for component in ['api', 'web']:
            docker=(root/f'apps/{component}/Dockerfile').read_text()
            block=docker.split('# BEGIN shared OpenSSL security',1)[1].split('# END shared OpenSSL security',1)[0]
            signing_run=block.split('RUN abuild-keygen',1)[1].split('\n\n',1)[0]
            self.assertIn('cp /root/.abuild/*.pub /security-packages/', signing_run)
            self.assertTrue(signing_run.rstrip().endswith('&& rm -rf /root/.abuild'))
            self.assertNotIn('\nRUN ', signing_run)
            blocks.append(block)
        self.assertEqual(blocks[0],blocks[1])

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
                result=measured.build('api', output, 'builder', cache_directory=root/'cache')
            self.assertEqual(result['exitCode'], 7)
            self.assertIsNone(result['imageId']); inspect.assert_not_called()
            self.assertEqual((old/'index.json').read_text(), 'old')

    def test_success_requires_export_index_and_replaces_cache_for_next_build(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); output=root/'logs'; output.mkdir(); cache=root/'cache'
            def build(command, **kwargs):
                self.assertIn('--load', command)
                target=cache/'api-next'; target.mkdir(parents=True)
                (target/'index.json').write_text('new')
                return type('Result', (), {'returncode': 0})()
            with patch.object(measured.subprocess, 'run', side_effect=build), patch.object(measured.subprocess, 'check_output', return_value='sha256:test\n'):
                result=measured.build('api', output, 'builder', cache_directory=cache)
            self.assertEqual(result['imageId'], 'sha256:test')
            self.assertEqual((cache/'api/index.json').read_text(), 'new')
            self.assertFalse((cache/'api-next').exists())
            with patch.object(measured.subprocess, 'run', return_value=type('Result', (), {'returncode': 0})()), patch.object(measured.subprocess, 'check_output', return_value='sha256:test\n'), self.assertRaisesRegex(ValueError, 'export its cache index'):
                measured.build('api', output, 'builder', cache_directory=cache)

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
