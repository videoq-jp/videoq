"""Bounded image builds with comparable timing and runner resource evidence.

Controlled paired measurements use only runner-local cache. Normal validation can
explicitly import a daily trusted-main local cache; no validation is reused.
All existing image tags are loaded for downstream smoke tests and scanners.
"""
import argparse
import hashlib
from concurrent.futures import ThreadPoolExecutor
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import threading
import tempfile
import tarfile
import time
import uuid

COMPONENTS = {
    'api': ('apps/api/Dockerfile', '.'),
    'worker': ('apps/worker/Dockerfile.onprem', 'apps/worker'),
    'web': ('apps/web/Dockerfile', '.'),
}


def verify_cache(output, builder=None):
    """Check actual BuildKit reuse and COPY invalidation without external images."""
    tag = f'videoq-cache-control:{uuid.uuid4().hex}'
    identities = []
    try:
        with tempfile.TemporaryDirectory(prefix='videoq-cache-control-') as directory:
            context = Path(directory)
            (context / 'Dockerfile').write_text('FROM scratch\nCOPY input /input\n')
            for index, content in enumerate(['first', 'first', 'changed']):
                (context / 'input').write_text(content)
                command = ['docker', 'buildx', 'build', '--load', '--provenance=false', '--platform', 'linux/amd64', '-t', tag]
                if builder:
                    command += ['--builder', builder]
                with (output / f'cache-control-{index}.log').open('w') as log:
                    subprocess.run(command + [directory], check=True, stdout=log, stderr=subprocess.STDOUT, timeout=120)
                identities.append(subprocess.check_output(['docker', 'image', 'inspect', '--format', '{{.Id}}', tag], text=True).strip())
        if identities[0] != identities[1] or identities[1] == identities[2]:
            raise RuntimeError('BuildKit did not preserve same-input identity and invalidate changed input')
        return {'sameInputReused': True, 'changedInputInvalidated': True, 'imageIds': identities}
    finally:
        subprocess.run(['docker', 'image', 'rm', tag], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30)



CONTROLLED_BUILDKIT_IMAGE = 'moby/buildkit@sha256:7583a0667093d941826bcd1d2878d6a360dfd08a82c93e6d6a6f6cce78801e12'


def cpu_set(value):
    result = set()
    for part in value.strip().split(','):
        if not part:
            continue
        if not re.fullmatch(r'\d+(?:-\d+)?', part):
            raise ValueError('Invalid effective CPU affinity')
        bounds = [int(item) for item in part.split('-')]
        first, last = bounds[0], bounds[-1]
        if last < first or last > 65535:
            raise ValueError('Invalid effective CPU range')
        result.update(range(first, last + 1))
    return result


def host_cgroup_limits(membership, cgroup_root=Path('/sys/fs/cgroup'), require_leaf=False):
    entries = [line[3:] for line in membership.read_text().splitlines() if line.startswith('0::')]
    if len(entries) != 1:
        raise ValueError('Controlled protocol requires cgroup v2 membership')
    root = cgroup_root.resolve()
    current = (root / entries[0].lstrip('/')).resolve()
    if not current.is_relative_to(root) or not current.is_dir():
        raise ValueError('Unresolved host cgroup membership')
    if require_leaf and not all((current / name).is_file() for name in ['cpu.max', 'memory.max']):
        raise ValueError('Actual builder cgroup controllers are not inspectable')
    quotas, memories, parents = [], [], []
    leaf = current
    while True:
        # The actual host root cgroup has no limit files; its absence is unlimited.
        # Child controllers can also be disabled while a parent remains limited.
        if (current / 'cpu.max').is_file():
            quota, period = (current / 'cpu.max').read_text().split()
            if int(period) <= 0:
                raise ValueError('Invalid inherited CPU quota period')
            if quota != 'max':
                quotas.append(int(quota) / int(period))
        if (current / 'memory.max').is_file():
            memory = (current / 'memory.max').read_text().strip()
            if memory != 'max':
                memories.append(int(memory))
        if current != leaf:
            parents.append({'path': '/' + str(current.relative_to(root)) if current != root else '/',
                'cpuMax': (current / 'cpu.max').read_text().strip() if (current / 'cpu.max').is_file() else None,
                'memoryMax': (current / 'memory.max').read_text().strip() if (current / 'memory.max').is_file() else None})
        if current == root:
            break
        current = current.parent
    return {'cpuQuotaCpus': min(quotas) if quotas else None,
            'memoryMaxBytes': min(memories) if memories else None,
            'membership': entries[0], 'parentLimits': parents}


def host_cpu_envelope(cgroup_root=Path('/sys/fs/cgroup'), membership=Path('/proc/self/cgroup')):
    if not hasattr(os, 'sched_getaffinity'):
        raise ValueError('Controlled protocol requires Linux effective affinity')
    return os.sched_getaffinity(0), host_cgroup_limits(membership, cgroup_root)['cpuQuotaCpus']


def builder_cgroup_envelope(pid, proc_root=Path('/proc'), cgroup_root=Path('/sys/fs/cgroup')):
    if type(pid) is not int or pid <= 0:
        raise ValueError('Missing actual BuildKit host PID')
    return host_cgroup_limits(proc_root / str(pid) / 'cgroup', cgroup_root, require_leaf=True)


def inspect_builder_limits(builder, cpus, memory_bytes):
    """Bind the inspected container to the selected single local BuildKit node."""
    rows = subprocess.check_output(['docker', 'buildx', 'ls', '--format=json'], text=True)
    builders = [json.loads(line) for line in rows.splitlines() if line.strip()]
    selected = [item for item in builders if item.get('Name') == builder]
    if len(selected) != 1 or selected[0].get('Driver') != 'docker-container' or selected[0].get('Err'):
        raise ValueError('Require the selected docker-container builder')
    nodes = selected[0].get('Nodes', [])
    if len(nodes) != 1 or nodes[0].get('Status') != 'running' or nodes[0].get('Err'):
        raise ValueError('Require exactly one running BuildKit node')
    node = nodes[0]
    context = json.loads(subprocess.check_output(['docker', 'context', 'inspect'], text=True))[0]
    endpoint = context['Endpoints']['docker']['Host']
    if not endpoint.startswith('unix://') or node.get('Endpoint') not in [endpoint, context['Name']]:
        raise ValueError('BuildKit node is not bound to this local Docker daemon')
    if os.environ.get('DOCKER_HOST', endpoint) != endpoint:
        raise ValueError('Docker host override differs from the inspected endpoint')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]*', node.get('Name', '')):
        raise ValueError('Invalid BuildKit node name')
    # docker/buildx v0.39.1 driver.BuilderName(node.Name), not a caller-supplied container.
    container = 'buildx_buildkit_' + node['Name']
    info = json.loads(subprocess.check_output(
        ['docker', 'container', 'inspect', container], text=True))[0]
    if info.get('Name') != '/' + container or info.get('Config', {}).get('Image') != CONTROLLED_BUILDKIT_IMAGE:
        raise ValueError('Selected BuildKit container/image identity mismatch')
    config = info['HostConfig']
    period, quota = config.get('CpuPeriod', 0), config.get('CpuQuota', 0)
    if not info.get('State', {}).get('Running') or period <= 0 or quota != period * cpus:
        raise ValueError('BuildKit CPU limit is missing or differs from the protocol')
    if config.get('Memory') != memory_bytes or config.get('MemorySwap') != memory_bytes:
        raise ValueError('BuildKit memory/swap limits differ from the protocol')
    host_allowed, host_quota = host_cpu_envelope()
    builder_ancestors = builder_cgroup_envelope(info['State'].get('Pid'))
    if not re.fullmatch('[a-f0-9]{64}', info.get('Id', '')) or info['Id'] not in builder_ancestors['membership']:
        raise ValueError('Host PID membership does not identify the selected BuildKit container')
    boot = subprocess.check_output(['docker', 'exec', container, 'cat', '/proc/sys/kernel/random/boot_id'], text=True).strip()
    if boot != Path('/proc/sys/kernel/random/boot_id').read_text().strip():
        raise ValueError('Selected Docker daemon is not on this measured Linux kernel')
    if ((builder_ancestors['cpuQuotaCpus'] is not None and builder_ancestors['cpuQuotaCpus'] < cpus) or
            (builder_ancestors['memoryMaxBytes'] is not None and builder_ancestors['memoryMaxBytes'] < memory_bytes)):
        raise ValueError('Actual builder ancestor CPU/memory limit is below the protocol')
    status = subprocess.check_output(['docker', 'exec', container, 'cat', '/proc/self/status'], text=True)
    matches = re.findall(r'^Cpus_allowed_list:\s*(.+)$', status, re.MULTILINE)
    if len(matches) != 1:
        raise ValueError('Missing effective container CPU affinity')
    container_allowed = cpu_set(matches[0])
    declared = config.get('CpusetCpus', '')
    if (len(host_allowed) < cpus or len(container_allowed) < cpus or
            not container_allowed.issubset(host_allowed) or
            (declared and len(cpu_set(declared)) < cpus) or
            (host_quota is not None and host_quota < cpus)):
        raise ValueError('Effective or inherited CPU affinity/quota is below the protocol')
    cgroup = subprocess.check_output(['docker', 'exec', container, 'cat',
        '/sys/fs/cgroup/cpu.max', '/sys/fs/cgroup/memory.max',
        '/sys/fs/cgroup/memory.swap.max'], text=True).splitlines()
    if len(cgroup) != 3 or cgroup[0].split() != [str(quota), str(period)] or cgroup[1:] != [str(memory_bytes), '0']:
        raise ValueError('Actual BuildKit cgroup limits differ from the protocol')
    return {'builder': builder, 'driver': selected[0]['Driver'], 'node': node['Name'],
            'endpoint': endpoint, 'container': container, 'containerId': info['Id'],
            'buildkitImage': info['Config']['Image'], 'buildkitVersion': node.get('Version'),
            'cpus': cpus, 'memoryBytes': memory_bytes, 'cpuPeriod': period, 'cpuQuota': quota,
            'memorySwapBytes': config['MemorySwap'], 'cpusetCpus': config.get('CpusetCpus', ''),
            'hostAllowedCpus': sorted(host_allowed), 'containerAllowedCpus': sorted(container_allowed),
            'hostInheritedQuotaCpus': host_quota, 'actualCgroupLimits': cgroup,
            'builderHostPid': info['State']['Pid'], 'builderHostCgroupEnvelope': builder_ancestors,
            'effectiveCpus': cpus, 'verifiedBeforeBuild': True}


def resources():
    memory = {}
    if Path('/proc/meminfo').exists():
        memory = dict(line.split(':', 1) for line in Path('/proc/meminfo').read_text().splitlines())
    return {'cpus': os.cpu_count(), 'memoryTotal': memory.get('MemTotal', '').strip(),
            'memoryAvailable': memory.get('MemAvailable', '').strip(),
            'loadAverage': list(os.getloadavg()),
            'diskFreeBytes': shutil.disk_usage('.').free}


def cache_arguments(component, cache_directory):
    """Only consume the exact restored component index; never import a registry."""
    if cache_directory is None:
        return []
    root = Path(cache_directory).resolve()
    if component not in COMPONENTS or ',' in str(root) or '\n' in str(root):
        raise ValueError('Invalid local build cache path or component')
    source = root / component
    target = root / (component + '-next')
    if Path(cache_directory).is_symlink() or source.is_symlink() or any(path.is_symlink() for path in source.rglob('*')):
        raise ValueError('Build cache must not contain symlinks')
    if target.exists():
        raise ValueError('Build cache export must use a fresh directory')
    arguments = []
    if (source / 'index.json').is_file():
        arguments += ['--cache-from', f'type=local,src={source}']
    return arguments + ['--cache-to', f'type=local,dest={target},mode=max']


def official_openssl():
    """Only the reviewed exact signed-package graph retires compiler receipts."""
    for component in ('api', 'web'):
        text = Path(f'apps/{component}/Dockerfile').read_text()
        if "'libssl3=3.5.10-r0' 'libcrypto3=3.5.10-r0'" not in text:
            return False
        if any(token in text for token in ('abuild-keygen', 'COPY --from=openssl-security ', 'apk add --no-network')):
            return False
    return True


def inspect_exported_cache(cache_directory, components=COMPONENTS, require_signer=True):
    """Inspect every exported blob without extracting or printing file contents."""
    inventory = {}
    for component in components:
        blobs = Path(cache_directory) / component / 'blobs/sha256'
        layers, public_key, size = 0, False, 0
        for blob in blobs.iterdir():
            if blob.is_symlink() or not re.fullmatch(r'[a-f0-9]{64}', blob.name):
                raise ValueError('Unexpected cache blob identity')
            with blob.open('rb') as stream:
                if hashlib.file_digest(stream, 'sha256').hexdigest() != blob.name:
                    raise ValueError('Cache blob digest mismatch')
            size += blob.stat().st_size
            try:
                with tarfile.open(blob, 'r|*') as archive:
                    layers += 1
                    for member in archive:
                        path = member.name.lstrip('./')
                        if path.startswith('root/.abuild/') and member.isfile():
                            raise ValueError('Private APK signer directory must not enter exported cache')
                        public_key |= path.startswith('security-packages/') and path.endswith('.pub')
            except tarfile.ReadError:
                try:
                    with blob.open() as stream:
                        if not isinstance(json.load(stream), dict):
                            raise ValueError('Unexpected cache metadata')
                except (ValueError, UnicodeError):
                    raise ValueError('Unrecognized cache blob') from None
        if not layers or (require_signer and component in ('api', 'web') and not public_key):
            raise ValueError('Exported cache lacks required image layers or public package key')
        inventory[component] = {'layers': layers, 'bytes': size, 'publicPackageKey': public_key, 'privateSignerEntries': 0}
    return inventory


def checkout_epoch(source):
    if not re.fullmatch(r'[a-f0-9]{40}', source) or os.environ.get('GITHUB_SHA', source) != source:
        raise ValueError('Cache epoch requires the exact checked-out source SHA')
    epoch = subprocess.check_output(['git', 'show', '-s', '--format=%ct', source], text=True).strip()
    if not re.fullmatch(r'[1-9][0-9]{0,11}', epoch):
        raise ValueError('Invalid source commit epoch')
    return epoch


def public_image_snapshot(tag):
    # Raw inspect/history stay in memory. Never persist Env, labels, build args,
    # command text or daemon diagnostics; even unknown extra fields are excluded.
    info = json.loads(subprocess.check_output(['docker', 'image', 'inspect', tag], text=True, stderr=subprocess.DEVNULL))[0]
    history = subprocess.check_output(['docker', 'image', 'history', '--no-trunc', '--format', '{{json .}}', tag], text=True, stderr=subprocess.DEVNULL)
    return {'id': info['Id'], 'created': info.get('Created'), 'os': info.get('Os'),
        'architecture': info.get('Architecture'),
        'rootfs': {key: info.get('RootFS', {}).get(key) for key in ('Type', 'Layers')},
        'history': [{'id': row.get('ID'), 'createdAt': row.get('CreatedAt'), 'size': row.get('Size'),
            'createdBySha256': hashlib.sha256(row.get('CreatedBy', '').encode()).hexdigest()}
            for row in map(json.loads, history.splitlines())]}


def compiler_vertex(text, component, cached=True):
    # Bind the command start, not a dependency package named curl in apk add.
    stage, command = ('ffmpeg-build', r'curl\b') if component == 'worker' else (
        'openssl-security', r'(?:cd /build/openssl\s+&&\s+)?abuild-keygen\b')
    vertices = set(re.findall(rf'^#(\d+) \[{stage}[^\]]*\] RUN {command}', text, re.M))
    if len(vertices) != 1:
        raise ValueError('Expected exactly one actual compiler vertex')
    vertex = next(iter(vertices))
    if cached != bool(re.search(rf'^#{vertex} CACHED$', text, re.M)):
        raise ValueError('Actual compiler cache receipt differs from the expected control')
    return vertex


COMPARISON_PATHS = ['.github/scripts/build-onprem-measured.py',
    '.github/scripts/test_build_onprem_measured.py', '.github/workflows/onprem-validation.yml',
    'apps/api/Dockerfile', 'apps/web/Dockerfile', 'apps/worker/Dockerfile.onprem', 'apps/security']


def comparison_changed():
    result = subprocess.run(['git', 'diff', '--quiet', 'HEAD^1', 'HEAD', '--', *COMPARISON_PATHS], check=False)
    if result.returncode not in (0, 1):
        raise ValueError('Cannot establish comparison change scope')
    return result.returncode == 1


def compiler_reference(source, epoch):
    """A real ancestor with identical compiler inputs, not an older full image."""
    paths = ['apps/api/Dockerfile', 'apps/web/Dockerfile', 'apps/security/openssl']
    def projection(ref):
        return subprocess.check_output(['git', 'ls-tree', '-r', ref, '--', *paths], text=True)
    current = projection(source)
    if not current or any(line.split()[0] != '100644' for line in current.splitlines()):
        raise ValueError('Compiler projection must contain only tracked regular files')
    # The checkout is the build context. Reject modifications and extra inputs.
    if (subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=all', '--', *paths], text=True) or
            subprocess.check_output(['git', 'ls-files', '--others', '--ignored', '--exclude-standard', '--', *paths], text=True)):
        raise ValueError('Compiler inputs differ from the trusted checkout')
    refs = subprocess.check_output(['git', 'rev-list', '--max-count=8', source], text=True).splitlines()[1:]
    for ref in refs:
        if not re.fullmatch('[a-f0-9]{40}', ref):
            raise ValueError('Invalid ancestor identity')
        other_epoch = subprocess.check_output(['git', 'show', '-s', '--format=%ct', ref], text=True).strip()
        if not re.fullmatch(r'[1-9][0-9]{0,11}', other_epoch):
            raise ValueError('Invalid ancestor epoch')
        if other_epoch != epoch and projection(ref) == current:
            return {'source': ref, 'sourceDateEpoch': other_epoch,
                'projectionSha256': hashlib.sha256(current.encode()).hexdigest(), 'paths': paths}
    return None


def verify_cross_commit(output, cache_directory, source, epoch, official_packages=False):
    """Finite compiler-only reuse/identity and real changed-input rejection."""
    output.mkdir()
    if official_packages:
        report = {'status': 'not-applicable', 'reason': 'Official signed OpenSSL packages replace the local compiler; no compiler reuse is claimed'}
        (output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
        return report
    reference = compiler_reference(source, epoch)
    if reference is None:
        return {'status': 'not-applicable', 'reason': 'No different-epoch ancestor with identical compiler projection in bounded history'}
    report = {'reference': reference, 'kind': 'compiler projection only; not ancestor runtime image equivalence', 'components': []}
    (output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
    with tempfile.TemporaryDirectory(prefix='videoq-compiler-proof-') as directory:
        root = Path(directory)
        proof_cache = root / 'cache'
        for component in ('api', 'web'):
            identities = []
            for index in range(2):
                builder, tag = 'videoq-compiler-' + uuid.uuid4().hex, 'videoq-compiler:' + uuid.uuid4().hex
                log_path = output / f'{component}-{index}.log'
                cache_source = Path(cache_directory) / component if index == 0 else proof_cache / component
                target = proof_cache / (component + '-next')
                started = time.monotonic()
                try:
                    with (output / f'{component}-{index}-builder.log').open('w') as log:
                        subprocess.run(['docker', 'buildx', 'create', '--name', builder, '--driver', 'docker-container', '--driver-opt',
                            'image=' + CONTROLLED_BUILDKIT_IMAGE, '--bootstrap'], check=True, stdout=log, stderr=subprocess.STDOUT)
                    with log_path.open('w') as log:
                        subprocess.run(['docker', 'buildx', 'build', '--builder', builder, '--load', '--progress=plain',
                            '--platform', 'linux/amd64', '--target', 'openssl-security', '--build-arg',
                            'SOURCE_DATE_EPOCH=' + reference['sourceDateEpoch'], '--cache-from', 'type=local,src=' + str(cache_source),
                            '--cache-to', 'type=local,dest=' + str(target) + ',mode=max', '-t', tag,
                            '-f', COMPONENTS[component][0], '.'], check=True, stdout=log, stderr=subprocess.STDOUT)
                    snapshot = public_image_snapshot(tag)
                    identities.append(snapshot['id'])
                    row = {'component': component, 'index': index, 'publicImage': snapshot,
                        'seconds': round(time.monotonic() - started, 3)}
                    report['components'].append(row)
                    (output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
                    row['compilerVertex'] = compiler_vertex(log_path.read_text(), component)
                    if (proof_cache / component).exists():
                        shutil.rmtree(proof_cache / component)
                    target.rename(proof_cache / component)
                finally:
                    subprocess.run(['docker', 'image', 'rm', tag], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    subprocess.run(['docker', 'buildx', 'rm', builder], check=True)
            if identities[0] != identities[1]:
                raise ValueError('Cross-commit compiler import changed strict image identity')
        report['cacheInventory'] = inspect_exported_cache(proof_cache, ('api', 'web'))
        (output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
        # Alter an actual COPY input in an isolated context; never edit checkout.
        context = root / 'changed'
        shutil.copytree('apps/security/openssl', context / 'apps/security/openssl')
        apkbuild = context / 'apps/security/openssl/APKBUILD'
        apkbuild.write_text("printf '%s\\n' 'Item70 changed compiler input control' >&2; exit 91\n" + apkbuild.read_text())
        builder = 'videoq-negative-' + uuid.uuid4().hex
        try:
            with (output / 'changed-builder.log').open('w') as log:
                subprocess.run(['docker', 'buildx', 'create', '--name', builder, '--driver', 'docker-container', '--driver-opt',
                    'image=' + CONTROLLED_BUILDKIT_IMAGE, '--bootstrap'], check=True, stdout=log, stderr=subprocess.STDOUT)
            with (output / 'changed.log').open('w') as log:
                result = subprocess.run(['docker', 'buildx', 'build', '--builder', builder, '--progress=plain', '--platform',
                    'linux/amd64', '--target', 'openssl-security', '--build-arg', 'SOURCE_DATE_EPOCH=' + reference['sourceDateEpoch'],
                    '--cache-from', 'type=local,src=' + str(proof_cache / 'api'), '-f', str(Path('apps/api/Dockerfile').resolve()), str(context)],
                    check=False, stdout=log, stderr=subprocess.STDOUT)
            text = (output / 'changed.log').read_text()
            vertex = compiler_vertex(text, 'api', cached=False)
            if result.returncode == 0 or not re.search(rf'^#{vertex} .*Item70 changed compiler input control', text, re.M) or not re.search(rf'^#{vertex} ERROR:', text, re.M):
                raise ValueError('Changed compiler input did not reach the deliberate compiler failure')
            report['changedInput'] = {'compilerVertex': vertex, 'exitCode': result.returncode, 'invalidated': True, 'exported': False}
        finally:
            subprocess.run(['docker', 'buildx', 'rm', builder], check=True)
    report['status'] = 'passed'
    (output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
    return report


def verify_imported_images(output, cache_directory, expected, source_epoch=None, official_packages=False):
    """A same-host fresh-builder import, separate from normal validation timings."""
    builder = 'videoq-cache-proof-' + uuid.uuid4().hex
    output.mkdir()
    created = False
    try:
        with (output / 'builder.log').open('w') as log:
            created = True
            subprocess.run(['docker', 'buildx', 'create', '--name', builder, '--driver', 'docker-container',
                '--driver-opt', 'image=' + CONTROLLED_BUILDKIT_IMAGE, '--bootstrap'], stdout=log,
                stderr=subprocess.STDOUT, check=True)
        rows = [build(component, output, builder, cache_directory=cache_directory, source_epoch=source_epoch) for component in COMPONENTS]
        for row in rows:
            component = row['component']
            if row['exitCode'] or row['imageId'] != expected[component]:
                raise ValueError('Imported build changed the tested image identity or failed')
            text = (output / f'{component}.log').read_text()
            if official_packages and component in ('api', 'web'):
                # Final image identity must still match exactly. There is no local
                # OpenSSL compiler to prove cached; do not fabricate that receipt.
                row['opensslSource'] = 'official-signed-packages'
            else:
                compiler_vertex(text, component)
        return {'kind': 'same-host fresh-builder import; not a cache-service hit or general wall-time benchmark', 'components': rows}
    finally:
        if created:
            subprocess.run(['docker', 'buildx', 'rm', builder], check=True)


def build(component, output, builder=None, dockerfile_variant="candidate", cache_directory=None, source_epoch=None):
    dockerfile, context = COMPONENTS[component]
    if dockerfile_variant == "baseline" and component in ("api", "web"):
        dockerfile = f".github/fixtures/onprem-build-baseline/{component}.Dockerfile"
    command = ['docker', 'buildx', 'build', '--load', '--progress=plain', '--platform', 'linux/amd64']
    if builder:
        command += ['--builder', builder]
    command += cache_arguments(component, cache_directory)
    if cache_directory is not None:
        if source_epoch is None:
            source_epoch = checkout_epoch(subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip())
        if not re.fullmatch(r'[1-9][0-9]{0,11}', source_epoch):
            raise ValueError('Invalid cache build epoch')
        command += ['--build-arg', 'SOURCE_DATE_EPOCH=' + source_epoch]
    command += ['-t', f'videoq-{component}:onprem-ci', '-f', dockerfile, context]
    started = time.monotonic()
    with (output / f'{component}.log').open('w') as log:
        result = subprocess.run(command, stdout=log, stderr=subprocess.STDOUT, check=False)
    identity = None
    row = {'component': component, 'seconds': round(time.monotonic() - started, 3),
        'exitCode': result.returncode, 'imageId': identity, 'sourceDateEpoch': source_epoch if cache_directory else None}
    try:
        if result.returncode == 0:
            identity = subprocess.check_output(['docker', 'image', 'inspect', '--format', '{{.Id}}',
                        f'videoq-{component}:onprem-ci'], text=True).strip()
            row['imageId'] = identity
            if cache_directory is not None:
                row['publicImage'] = public_image_snapshot(f'videoq-{component}:onprem-ci')
    finally:
        (output / f'{component}.json').write_text(json.dumps(row, indent=2) + '\n')
    if result.returncode == 0:
        if cache_directory is not None:
            root = Path(cache_directory).resolve()
            source, target = root / component, root / (component + '-next')
            if not (target / 'index.json').is_file():
                raise ValueError('Successful cached build did not export its cache index')
            if source.exists():
                shutil.rmtree(source)
            target.rename(source)
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--parallelism', type=int, choices=[1, 2], default=1)
    parser.add_argument('--output', type=Path, default=Path('artifacts/onprem-build'))
    parser.add_argument('--dockerfile-variant', choices=['baseline', 'candidate'], default='candidate')
    parser.add_argument('--builder')
    parser.add_argument('--cache-directory', type=Path)
    parser.add_argument('--verify-cache-import', action='store_true')
    parser.add_argument('--verify-cache-import-on-change', action='store_true')
    parser.add_argument('--required-builder-cpus', type=int)
    parser.add_argument('--required-builder-memory', type=int)
    parser.add_argument('--repetitions', type=int, choices=[1, 2, 3], default=1)
    args = parser.parse_args()
    if (args.verify_cache_import or args.verify_cache_import_on_change) and not args.cache_directory:
        parser.error('Import verification requires the explicit local cache')
    if args.cache_directory and (args.dockerfile_variant != 'candidate' or not args.builder or args.required_builder_cpus is not None or args.required_builder_memory is not None):
        parser.error('External local cache requires an explicit builder and is excluded from controlled paired measurements')
    args.output.mkdir(parents=True, exist_ok=True)
    report = {'source': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(),
        'parallelism': args.parallelism, 'dockerfileVariant': args.dockerfile_variant, 'before': resources(),
        'cachePolicy': 'runner-local only; no external cache imported or published',
        'platform': 'linux/amd64', 'startedAt': time.time(), 'components': []}
    if args.cache_directory:
        report['cachePolicy'] = 'explicit local BuildKit import/export; workflow permits daily trusted-main snapshots; all validation still executes'
        report['sourceDateEpoch'] = checkout_epoch(report['source'])
    controls = [args.required_builder_cpus, args.required_builder_memory]
    if any(value is not None for value in controls):
        if not all(value is not None for value in controls) or not args.builder:
            parser.error('Paired resource controls require builder, CPU and memory limits')
        if args.required_builder_cpus <= 0 or args.required_builder_memory <= 0:
            parser.error('Builder resource limits must be positive')
        report['buildkitLimits'] = inspect_builder_limits(
            args.builder, args.required_builder_cpus, args.required_builder_memory)
        report['runnerImage'] = {'os': os.environ.get('ImageOS'), 'version': os.environ.get('ImageVersion')}
        if Path('/proc/cpuinfo').exists():
            report['cpuModelNames'] = sorted(set(line.split(':', 1)[1].strip()
                for line in Path('/proc/cpuinfo').read_text().splitlines()
                if line.startswith('model name') and ':' in line))
    report['cacheControl'] = verify_cache(args.output, args.builder)
    started = time.monotonic()
    stop = threading.Event()
    samples = []

    def sample():
        while not stop.wait(2):
            samples.append(resources())

    sampler = threading.Thread(target=sample, daemon=True)
    sampler.start()
    report['runs'] = []
    try:
        for index in range(args.repetitions):
            output = args.output / f'run-{index + 1}'
            output.mkdir(exist_ok=True)
            run_started = time.monotonic()
            with ThreadPoolExecutor(max_workers=args.parallelism) as pool:
                components = list(pool.map(lambda component: build(component, output, args.builder, args.dockerfile_variant, args.cache_directory, report.get('sourceDateEpoch')), COMPONENTS))
            report['runs'].append({'index': index + 1, 'seconds': round(time.monotonic() - run_started, 3), 'components': components})
            report['components'].extend(components)
            if any(row['exitCode'] != 0 for row in components):
                break
    finally:
        stop.set()
        sampler.join()
    if 'buildkitLimits' in report:
        report['buildkitLimitsAfter'] = inspect_builder_limits(args.builder, args.required_builder_cpus, args.required_builder_memory)
        if report['buildkitLimitsAfter'] != report['buildkitLimits']:
            raise ValueError('BuildKit identity or effective limits changed during timing')
    report['resourceSamples'] = samples
    report.update(seconds=round(time.monotonic() - started, 3), after=resources())
    report['failedBuilds'] = sum(row['exitCode'] != 0 for row in report['components'])
    (args.output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
    if args.cache_directory and not report['failedBuilds']:
        verification_started = time.monotonic()
        try:
            official_packages = official_openssl()
            report['opensslSource'] = 'official-signed-packages' if official_packages else 'local-backport-compiler'
            report['cacheInventory'] = inspect_exported_cache(args.cache_directory, require_signer=not official_packages)
            (args.output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
            verify = args.verify_cache_import or (args.verify_cache_import_on_change and comparison_changed())
            report['comparisonPolicy'] = {'requestedAlways': args.verify_cache_import,
                'requestedOnChange': args.verify_cache_import_on_change, 'executed': verify}
            if verify:
                report['importVerification'] = verify_imported_images(args.output / 'import-proof', args.cache_directory,
                    {row['component']: row['imageId'] for row in report['runs'][-1]['components']}, report['sourceDateEpoch'], official_packages=official_packages)
                report['crossCommitVerification'] = verify_cross_commit(args.output / 'cross-commit-proof', args.cache_directory,
                    report['source'], report['sourceDateEpoch'], official_packages=official_packages)
        except Exception:
            report['cacheVerificationFailed'] = True
            raise
        finally:
            report['cacheVerificationSeconds'] = round(time.monotonic() - verification_started, 3)
            report['totalBuildAndVerificationSeconds'] = round(time.monotonic() - started, 3)
            (args.output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
    (args.output / 'result.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report))
    if report['failedBuilds']:
        raise SystemExit('Image build failed; inspect retained component logs')


if __name__ == '__main__':
    main()
