const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {assess, nativeMasks} = require('./check-vllm-applicability.cjs');
const hash = text => createHash('sha256').update(text).digest('hex');
const image = 'vllm/vllm-openai@sha256:' + 'a'.repeat(64);
const now = new Date('2026-11-12T00:00:00Z');
function fixture() {
  const file = {mode: 420, path: '/usr/include/linux/example.h', sha256: 'b'.repeat(64)};
  const headerHash = hash(JSON.stringify([file]));
  const audio = '{"locked":true}\n';
  const packages = {apt: '2.8.3'};
  const policy = {status: 'not_affected', owner: 'reviewer', scope: 'exact serving workload', references: ['https://example.test/review'],
    reviewedAt: '2026-11-01T00:00:00Z', expiresAt: '2026-11-30T00:00:00Z', image, os: {ID: 'ubuntu', VERSION_ID: '24.04'},
    osPackages: packages, kernelHeaderInventorySha256: headerHash, kernelHeaderCount: 1, pipVendorBomSha256: 'reviewed-bom',
    runtimePython: {msgpack: '1.2.4'}, audioLockSha256: hash(audio), allowedArgs: [['/models/reviewed']],
    maskedNativeDirectories: [...nativeMasks],
    groups: [{type: 'ubuntu', origin: 'unused-tools', status: 'not_affected', impactStatement: 'APT acquisition is not performed by this serving command', references: ['https://example.test/advisory'],
      vulnerabilities: ['CVE-reviewed'], packages: {apt: {version: '2.8.3', purl: 'pkg:deb/ubuntu/apt@2.8.3?arch=amd64&distro=ubuntu-24.04'}}}]};
  const native = {status: 'passed', inventory: {os: policy.os, packages, kernelHeaders: {inventorySha256: headerHash, count: 1, kernelBinariesOrModules: false, files: [file]},
    pipVendor: {sha256: 'reviewed-bom'}, python: {msgpack: {version: '1.2.4', modulePath: '/usr/local/lib/python3.12/dist-packages/msgpack/__init__.py'}}}};
  const container = {image, command: ['vllm', 'serve'], args: ['/models/reviewed'],
    securityContext: {allowPrivilegeEscalation: false, readOnlyRootFilesystem: true, capabilities: {drop: ['ALL']}},
    env: [{name: 'HF_HUB_OFFLINE', value: '1'}, {name: 'HOME', value: '/tmp'}, {name: 'PYTHONPATH', value: '/opt/videoq-audio'}],
    volumeMounts: [{name: 'models', mountPath: '/models', readOnly: true}, {name: 'tmp', mountPath: '/tmp'}, {name: 'shm', mountPath: '/dev/shm'}, {name: 'vllm-audio', mountPath: '/opt/videoq-audio', readOnly: true},
      ...nativeMasks.map(mountPath => ({name: 'unused-native', mountPath, readOnly: true}))]};
  const documents = [{kind: 'ConfigMap', data: {'wheels.json': audio}}, {kind: 'Deployment', spec: {template: {
    metadata: {annotations: {'videoq.io/audio-lock': hash(audio)}}, spec: {automountServiceAccountToken: false,
      securityContext: {runAsNonRoot: true, runAsUser: 10001, seccompProfile: {type: 'RuntimeDefault'}},
      containers: [container], volumes: [{name: 'tmp', emptyDir: {sizeLimit: '4Gi'}}, {name: 'unused-native', emptyDir: {sizeLimit: '1Mi'}}]}}}}];
  const report = {Metadata: {RepoDigests: [image]}, Results: [{Type: 'ubuntu', Vulnerabilities: [{PkgName: 'apt', InstalledVersion: '2.8.3', Severity: 'HIGH', VulnerabilityID: 'CVE-reviewed', PkgIdentifier: {PURL: policy.groups[0].packages.apt.purl}}]}]};
  return {policy, native, profiles: Array.from({length: 10}, () => structuredClone(documents)), report};
}
const run = f => assess(f.report, f.policy, f.native, f.profiles, now);
test('base DNS finding requires the actual patched overlay, bounded parser check and matching lock', () => {
  const f = fixture();
  const replacement = {name: 'dnspython', version: '2.9.2', modulePath: '/opt/videoq-audio/dns/__init__.py', check: 'security.dnspython'};
  f.policy.groups.push({type: 'python-pkg', origin: 'runtime-overlay', status: 'not_affected', impactStatement: 'Pinned patched import required',
    references: ['https://github.com/rthalley/dnspython/security/advisories/GHSA-vvf4-9x63-8xvv'], vulnerabilities: ['CVE-2026-128089'],
    packages: {dnspython: {version: '2.9.1', purl: 'pkg:pypi/dnspython@2.9.1'}}, replacement});
  f.report.Results.push({Type: 'python-pkg', Vulnerabilities: [{PkgName: 'dnspython', InstalledVersion: '2.9.1', Severity: 'HIGH',
    VulnerabilityID: 'CVE-2026-128089', PkgIdentifier: {PURL: 'pkg:pypi/dnspython@2.9.1'}}]});
  const runtime = {status: 'passed', checks: {audioLock: {status: 'passed', details: f.policy.audioLockSha256},
    'security.dnspython': {status: 'passed', details: {version: '2.9.2', modulePath: replacement.modulePath, oversizedWksRejected: true}}}};
  const evaluate = proof => assess(f.report, f.policy, f.native, f.profiles, now, proof);
  assert.equal(evaluate(runtime).accepted.length, 2);
  assert.throws(() => evaluate(undefined));
  for (const mutate of [r => r.status = 'failed', r => r.checks.audioLock.details = 'old-lock',
    r => r.checks['security.dnspython'].status = 'failed', r => r.checks['security.dnspython'].details.version = '2.9.1',
    r => r.checks['security.dnspython'].details.modulePath = '/usr/local/lib/python3.12/dist-packages/dns/__init__.py',
    r => r.checks['security.dnspython'].details.oversizedWksRejected = false]) {
    const copy = structuredClone(runtime); mutate(copy); assert.throws(() => evaluate(copy));
  }
  // Another finding in the same base package remains unassessed.
  f.report.Results[1].Vulnerabilities[0].VulnerabilityID = 'CVE-new';
  assert.equal(evaluate(runtime).blocking.length, 1);
});
test('keeps exact reviewed findings visible while new CVEs, versions and identities block', () => {
  const f = fixture(); const result = run(f);
  assert.equal(result.accepted.length, 1); assert.equal(result.blocking.length, 0);
  for (const mutate of [v => v.VulnerabilityID = 'CVE-new', v => v.InstalledVersion = 'unreviewed', v => v.PkgIdentifier.PURL = 'unreviewed']) {
    const changed = fixture(); mutate(changed.report.Results[0].Vulnerabilities[0]);
    assert.equal(run(changed).blocking.length, 1);
  }
});
test('scanner aliases match an existing assessment without accepting unrelated IDs', () => {
  const f = fixture();
  const finding = f.report.Results[0].Vulnerabilities[0];
  finding.VulnerabilityID = 'GHSA-equivalent';
  finding.Aliases = ['GHSA-equivalent', 'CVE-reviewed'];
  assert.equal(run(f).accepted.length, 1);
  finding.Aliases = ['GHSA-equivalent', 'CVE-unreviewed'];
  assert.equal(run(f).blocking.length, 1);
});
test('rejects expired reviews, changed image files, package managers and runtime paths', () => {
  for (const mutate of [f => f.policy.expiresAt = '2026-11-11T00:00:00Z', f => f.policy.expiresAt = '2027-01-01T00:00:00Z',
    f => f.native.status = 'failed', f => f.native.inventory.kernelHeaders.files[0].sha256 = 'modified',
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true, f => f.native.inventory.pipVendor.sha256 = 'changed',
    f => f.native.inventory.packages = {apt: 'other'}, f => f.native.inventory.python.msgpack.modulePath = '/pip/_vendor/msgpack.py',
    f => f.profiles.pop()]) {
    const changed = fixture(); mutate(changed); assert.throws(() => run(changed));
  }
});
test('startup shells, writable roots, changed models, hooks and injected code invalidate review', () => {
  for (const mutate of [c => c.command = ['sh', '-c'], c => c.args = ['/models/unreviewed'], c => c.lifecycle = {postStart: {}},
    c => c.securityContext.readOnlyRootFilesystem = false, c => c.env.push({name: 'LD_PRELOAD', value: '/tmp/library.so'}),
    c => c.env.push({name: "TORCHDYNAMO_DISABLE", value: "1"}),
    c => c.volumeMounts[0].readOnly = false]) {
    const changed = fixture(); mutate(changed.profiles[0][1].spec.template.spec.containers[0]);
    assert.throws(() => run(changed));
  }
});

test('native findings require exact empty read-only masks and actual runtime proof', () => {
  const f = fixture();
  const directory = '/usr/local/lib/python3.12/dist-packages/mooncake';
  const locations = [directory + '/libetcd_wrapper.so'];
  f.policy.groups.push({type: 'go-module', origin: 'masked-native', status: 'not_affected',
    impactStatement: 'Native code is hidden by mandatory empty read-only mounts', references: ['review'],
    vulnerabilities: ['GO-reviewed'], packages: {stdlib: {version: 'go1.25.10', purl: 'pkg:golang/stdlib@1.25.10', locations}}});
  f.report.Results.push({Type: 'go-module', Vulnerabilities: [{PkgName: 'stdlib', InstalledVersion: 'go1.25.10',
    Severity: 'HIGH', VulnerabilityID: 'GO-reviewed', PkgIdentifier: {PURL: 'pkg:golang/stdlib@1.25.10'}, Locations: locations}]});
  const runtime = {status: 'passed', checks: {'security.maskedNative': {status: 'passed', details: [...nativeMasks]}}};
  const evaluate = (value = f, proof = runtime) => assess(value.report, value.policy, value.native, value.profiles, now, proof);
  assert.equal(evaluate().blocking.length, 0);
  assert.throws(() => evaluate(f, null));
  for (const mutate of [value => value.profiles[0][1].spec.template.spec.containers[0].volumeMounts.pop(),
    value => value.profiles[0][1].spec.template.spec.containers[0].volumeMounts.at(-1).readOnly = false,
    value => value.profiles[0][1].spec.template.spec.containers.push({image: 'writer', volumeMounts: [{name: 'unused-native', mountPath: '/write'}]}),
    value => value.report.Results[1].Vulnerabilities[0].Locations = ['/unmasked/library.so']]) {
    const copy = structuredClone(f); mutate(copy); assert.throws(() => evaluate(copy));
  }
  const copy = structuredClone(f); copy.report.Results[1].Vulnerabilities[0].VulnerabilityID = 'GO-new';
  assert.equal(evaluate(copy).blocking.length, 1);
});

test('75 new kernel CVEs require exact primary records, package locations and native files', () => {
  const policy = require('../../apps/inference/vllm/security/runtime-assessment.json');
  const evidence = require('../../apps/inference/vllm/security/kernel-20261126-review.json');
  const make = () => {
    const f = fixture();
    f.policy.image = evidence.image;
    f.report.Metadata.RepoDigests = [evidence.image];
    for (const documents of f.profiles) documents[1].spec.template.spec.containers[0].image = evidence.image;
    Object.assign(f.policy, {kernelAffectedFileReview: structuredClone(policy.kernelAffectedFileReview),
      kernelHeaderInventorySha256: evidence.inventorySha256, kernelHeaderCount: 990});
    f.policy.osPackages['linux-libc-dev'] = '6.8.0-147.147';
    f.native.inventory.kernelHeaders = {files: structuredClone(evidence.inventoryFiles), count: 990, inventorySha256: evidence.inventorySha256, kernelBinariesOrModules: false};
    f.policy.groups = [structuredClone(policy.groups.find(group => group.origin === 'kernel-headers-exact-files'))];
    f.report.Results[0].Vulnerabilities = evidence.rows.map(row => ({Severity: 'HIGH', VulnerabilityID: row.cve, PkgName: row.package,
      InstalledVersion: row.version, PkgIdentifier: {PURL: row.normalizedPurl}, Locations: row.locations}));
    return f;
  };
  assert.equal(run(make()).accepted.length, 75);
  for (const mutate of [
    f => f.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].InstalledVersion = '6.8.0-149.149',
    f => f.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL += '&upstream=other',
  ]) { const f = make(); mutate(f); assert.equal(run(f).blocking.length, 1); }
  for (const mutate of [
    f => f.report.Results[0].Vulnerabilities[0].Locations = ['/tmp/injected.so'],
    f => { const v = f.report.Results[0].Vulnerabilities[0]; v.Aliases = [v.VulnerabilityID]; v.VulnerabilityID = 'forged-alias'; },
    f => f.native.inventory.kernelHeaders.files[0].sha256 = '0'.repeat(64),
    f => f.native.inventory.kernelHeaders.files[0].mode = 0o755,
    f => f.native.inventory.kernelHeaders.files[0].path = '/tmp/header.h',
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true,
    f => f.policy.kernelAffectedFileReview.sha256 = '0'.repeat(64),
    f => f.policy.kernelAffectedFileReview.file = '../runtime-assessment.json',
    f => f.profiles[0][1].spec.template.spec.securityContext.runAsUser = 0,
    f => f.profiles[0][1].spec.template.spec.securityContext.seccompProfile.type = 'Unconfined',
    f => f.profiles[0][1].spec.template.spec.containers[0].securityContext.capabilities.drop = [],
  ]) { const f = make(); mutate(f); assert.throws(() => run(f)); }
});

test('mask schema rejects omission, relocation, write access and unreviewed native paths', () => {
  for (const mutate of [f => delete f.policy.maskedNativeDirectories,
    f => f.policy.maskedNativeDirectories.pop(),
    f => f.policy.maskedNativeDirectories.push('/usr/lib'),
    f => f.profiles[0][1].spec.template.spec.containers[0].volumeMounts.at(-1).readOnly = false,
    f => f.profiles[0][1].spec.template.spec.containers[0].volumeMounts.at(-1).mountPath += '/nested',
    f => f.profiles[0][1].spec.template.spec.volumes.at(-1).emptyDir = {medium: 'Memory'},
    f => f.profiles[0][1].spec.template.spec.containers[0].args = ['/models/video-unreviewed']]) {
    const f = fixture(); mutate(f); assert.throws(() => run(f));
  }
});

test('required actual-render gate has locked dependency and Helm prerequisites before native execution', () => {
  const {readFileSync} = require('node:fs');
  const workflow = readFileSync('.github/workflows/upstream-vllm.yml', 'utf8');
  const install = workflow.indexOf('npm ci --ignore-scripts --workspace @videoq/api');
  const helm = workflow.indexOf('name: Install the reviewed Helm renderer');
  const gate = workflow.indexOf('name: Validate all supported native profiles and mandatory masks');
  const runtime = workflow.indexOf('name: Verify upstream audio imports');
  assert.ok(install >= 0 && helm > install && gate > helm && runtime > gate);
  const gateBlock = workflow.slice(gate, workflow.indexOf('      - ', gate));
  assert.ok(gateBlock.includes('HELM_BIN: ${{ runner.temp }}/helm/helm'));
  assert.ok(gateBlock.includes('node .github/scripts/check-vllm-render.cjs'));
  assert.ok(!gateBlock.includes('continue-on-error') && !gateBlock.includes('if:'));
  for (const name of ['upstream-vllm.yml', 'patched-audio-candidate.yml']) {
    const text = readFileSync('.github/workflows/' + name, 'utf8');
    for (const directory of nativeMasks) assert.ok(text.includes('--tmpfs ' + directory + ':ro,size=1m'));
  }
});

// Historical unit evidence only. No production module/cache/global is changed.
// Substitute only the two exact historical source/proof paths in a separate
// compiled module; every other filesystem read remains the real reader.
function historicalMaskedEvaluator() {
  const fs = require('node:fs'), path = require('node:path');
  const evaluator = path.join(__dirname, 'check-vllm-applicability.cjs');
  const runtime = path.join(__dirname, 'check-vllm-runtime.py');
  const archived = fs.readFileSync(path.join(__dirname, 'fixtures/vllm-historical/check-vllm-runtime-eec22a49.py.txt'));
  assert.equal(hash(archived), '511807d5a341b681c6ff6658c058cfcb049f7fa59dd1d68264b1cd153fc9264b');
  const proofPath = path.join(__dirname, '../../apps/inference/vllm/security/masked-ffmpeg-20261126-review.json');
  const oldProof = fs.readFileSync(path.join(__dirname, 'fixtures/vllm-historical/masked-ffmpeg-eec22a49-review.json.txt'));
  assert.equal(hash(oldProof), '92c1a5eb3848dc77178b439e4be47e274b576170106af10f2ca556c373effc63');
  const isolated = {exports: {}};
  const readFileSync = (file, ...options) => {
    const target = path.resolve(String(file));
    const bytes = target === runtime ? archived : target === proofPath ? oldProof : undefined;
    return bytes ? (options[0] ? bytes.toString(typeof options[0] === 'string' ? options[0] : options[0].encoding) : bytes)
      : fs.readFileSync(file, ...options);
  };
  const compile = require('node:vm').compileFunction(fs.readFileSync(evaluator, 'utf8'),
    ['require', 'module', 'exports', '__dirname'], {filename: evaluator});
  compile(name => name === 'node:fs' ? {...fs, readFileSync} : require(name), isolated, isolated.exports, __dirname);
  return isolated.exports.assess;
}
const historicalAssess = historicalMaskedEvaluator();
// Evaluate exact production reviews inside the current renewal window rather than
// on their original dates; expiry cases use the instant after that window.
const activePolicy = require('../../apps/inference/vllm/security/runtime-assessment.json');
const activeNow = new Date(Date.parse(activePolicy.reviewedAt) + 3600000);
const afterActiveExpiry = new Date(Date.parse(activePolicy.expiresAt) + 1);

function exactMaskedFixture(historical = true) {
  const policy = structuredClone(require('../../apps/inference/vllm/security/runtime-assessment.json'));
  // Historical cases exercise only the policy evidence available at that time.
  if (historical) {
    delete policy.additionalKernelAffectedFileReview;
    delete policy.additionalMaskedFfmpegReview;
    // The policy window in force when this historical evidence was produced.
    policy.reviewedAt = '2026-11-20T19:36:35.346250+00:00';
    policy.expiresAt = '2026-12-10T21:05:42.246607+00:00';
  }
  const evidence = historical
    ? JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,
      'fixtures/vllm-historical/masked-ffmpeg-eec22a49-review.json.txt'), 'utf8'))
    : require('../../apps/inference/vllm/security/masked-ffmpeg-20261126-review.json');
  const f = fixture();
  f.policy = policy;
  if (historical) {
    f.policy.runtimeProbeSourceSha256 = '511807d5a341b681c6ff6658c058cfcb049f7fa59dd1d68264b1cd153fc9264b';
    f.policy.maskedFfmpegReview.sha256 = '92c1a5eb3848dc77178b439e4be47e274b576170106af10f2ca556c373effc63';
  }
  f.native = {status: 'passed', inventory: structuredClone(evidence.nativeInventory)};
  f.runtime = {status: 'passed', checks: structuredClone(evidence.requiredRuntimeChecks)};
  const documents = f.profiles[0];
  const lock = require('node:fs').readFileSync(historical
    ? require('node:path').join(__dirname, 'fixtures/vllm-historical/audio-wheels-eec22a49.json.txt')
    : 'charts/videoq-inference/files/vllm-audio-wheels.json', 'utf8');
  if (historical) {
    assert.equal(hash(lock), '4bd306454e793d6e2dcb67a94db771e703e9b5c2f7202ae98d8b53b4d27b4f7e');
    f.policy.audioLockSha256 = hash(lock);
    // This receipt exercised the historical guard, never the current adapter.
    f.policy.audioGuardSha256 = 'ea09f7753f1ad771f9d7acc6b1a33289e20b6f59e83ac367e03513ffb3a2bb5a';
    assert.equal(JSON.parse(lock).runtimeGuardSha256, f.policy.audioGuardSha256);
  }
  documents[0].data['wheels.json'] = lock;
  const pod = documents[1].spec.template.spec, container = pod.containers[0];
  documents[1].spec.template.metadata.annotations['videoq.io/audio-lock'] = policy.audioLockSha256;
  container.image = policy.image; container.args = policy.allowedArgs[0];
  container.env = [{name: 'HF_HUB_OFFLINE', value: '1'}, {name: 'HOME', value: '/tmp'}, {name: 'PYTHONPATH', value: '/opt/videoq-audio'}];
  container.volumeMounts = [{name: 'models', mountPath: '/models', readOnly: true}, {name: 'tmp', mountPath: '/tmp'},
    {name: 'shm', mountPath: '/dev/shm'}, {name: 'vllm-audio', mountPath: '/opt/videoq-audio', readOnly: true},
    ...nativeMasks.map(mountPath => ({name: 'unused-native', mountPath, readOnly: true}))];
  pod.volumes.push({name: 'unused-native', emptyDir: {sizeLimit: '1Mi'}});
  f.profiles = Array.from({length: 10}, () => structuredClone(documents));
  f.report = {Metadata: {RepoDigests: [policy.image], ImageConfig: {architecture: 'amd64', os: 'linux'}}, Results: [{Type: 'binary',
    Vulnerabilities: evidence.rows.map(row => ({Severity: 'CRITICAL', VulnerabilityID: row.cve, PkgName: row.package,
      InstalledVersion: row.version, PkgIdentifier: {PURL: row.purl}, Locations: [...row.locations]}))}]};
  return f;
}
const runMasked = f => historicalAssess(f.report, f.policy, f.native, f.profiles, new Date('2026-11-26T00:00:00Z'), f.runtime);
test('historical eec22 proof unit case requires complete native evidence; separate audio is untouched', () => {
  const f = exactMaskedFixture();
  assert.equal(runMasked(f).accepted.length, 11);
  const audioPolicy = require('../../apps/inference/vllm/security/runtime-assessment.json').audioAssessments;
  assert.ok(Array.isArray(audioPolicy));
  assert.ok(!JSON.stringify(audioPolicy).includes('CVE-2026-135736'));
  const evidence = require('../../apps/inference/vllm/security/masked-ffmpeg-20261126-review.json');
  const audioResult = require('./check-vllm-scan.cjs').assessAudioRuntime({blocking: evidence.rows.map(row => ({
    VulnerabilityID: row.cve, PkgName: 'ffmpeg', InstalledVersion: '9.0.2',
    PkgIdentifier: {PURL: 'pkg:generic/ffmpeg@9.0.2'}, Locations: f.runtime.checks['security.servingAudioBoundary'].details.loadedFfmpegLibraries,
  }))}, f.policy, f.runtime);
  assert.equal(audioResult.blocking.length, 11); assert.equal(audioResult.accepted.length, 0);
  for (const mutate of [f => f.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].InstalledVersion = '9.0.2',
    f => f.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL = 'pkg:generic/ffmpeg@9.0.2']) {
    const changed = exactMaskedFixture(); mutate(changed); assert.equal(runMasked(changed).blocking.length, 1);
  }
});
test('historical masked-proof unit controls reject mutated native/source/location/profile evidence', () => {
  for (const mutate of [
    f => f.runtime = undefined, f => f.runtime.status = 'failed', f => f.runtime.checks = {},
    f => delete f.runtime.checks['security.maskedNativeDenial'],
    f => f.runtime.checks['security.maskedNativeDenial'].details.absoluteLoadsDenied.pop(),
    f => f.runtime.checks['security.maskedNativeDenial'].details.imports[0].result = 'code_imported',
    f => f.runtime.checks['security.maskedNativeDenial'].details.torchcodec.importsDenied.pop(),
    f => f.runtime.checks['security.maskedNative'].details.pop(),
    f => f.runtime.checks['security.servingAudioBoundary'].details.loadedFfmpegLibraries.push('/usr/lib/libavcodec.so'),
    f => f.runtime.checks['security.servingAudioBoundary'].details.diagnosticImportMaps.afterMediaAudioImport = [],
    f => f.runtime.checks['security.servingAudioBoundary'].details.pyavWheelMembers['av/filter/graph.abi3.so'] = '0'.repeat(64),
    f => f.runtime.checks['security.servingAudioBoundary'].details.validCases.pop(),
    f => f.runtime.checks['security.servingAudioBoundary'].details.calls = [],
    f => f.runtime.checks['security.servingAudioBoundary'].details.nativeFilterTraceComplete = true,
    f => f.native.inventory.kernelHeaders.files[0].sha256 = '0'.repeat(64),
    f => f.policy.runtimeProbeSourceSha256 = '0'.repeat(64),
    f => f.policy.maskedFfmpegReview.sha256 = '0'.repeat(64),
    f => f.policy.maskedFfmpegReview.file = '../runtime-assessment.json',
    f => delete f.policy.groups.find(g => g.exactFindingReview).exactFindingReview,
    f => f.report.Metadata.ImageConfig.architecture = 'arm64',
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/unmasked/libavcodec.so'),
    f => { const v = f.report.Results[0].Vulnerabilities[0]; v.Aliases = [v.VulnerabilityID]; v.VulnerabilityID = 'forged-alias'; },
    f => f.profiles[0][1].spec.template.spec.containers[0].volumeMounts.pop(),
    f => f.profiles[0][1].spec.template.spec.containers[0].volumeMounts.at(-1).readOnly = false,
  ]) { const f = exactMaskedFixture(); mutate(f); assert.throws(() => runMasked(f)); }
});

// This calls the actual production evaluator and current source; no archived
// source substitution is in its path. The old actual receipt must stay blocked.
test('active production evaluator still rejects historical proof after explicit fresh proof review', () => {
  const f = exactMaskedFixture(false);
  const old = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,
    'fixtures/vllm-historical/masked-ffmpeg-eec22a49-review.json.txt'), 'utf8'));
  f.runtime = {status: 'passed', checks: structuredClone(old.requiredRuntimeChecks)};
  const activeSourceHash = hash(require('node:fs').readFileSync(require('node:path').join(__dirname, 'check-vllm-runtime.py')));
  assert.equal(f.policy.runtimeProbeSourceSha256, activeSourceHash);
  assert.equal(hash(require('node:fs').readFileSync('charts/videoq-inference/files/vllm-audio-wheels.json')), f.policy.audioLockSha256);
  const oldSourceHash = '511807d5a341b681c6ff6658c058cfcb049f7fa59dd1d68264b1cd153fc9264b';
  assert.notEqual(activeSourceHash, oldSourceHash);
  const current = require('../../apps/inference/vllm/security/masked-ffmpeg-20261126-review.json');
  assert.throws(() => assess(f.report, f.policy, f.native, f.profiles,
    activeNow, f.runtime), error => error.code === 'ERR_ASSERTION'
      && error.actual === f.runtime.checks
      && hash(JSON.stringify(error.expected)) === hash(JSON.stringify(current.requiredRuntimeChecks)));
});

test('current policy guard identity matches production source, locked adapter and probe pin', () => {
  const fs = require('node:fs'), path = require('node:path');
  const policy = require('../../apps/inference/vllm/security/runtime-assessment.json');
  const root = path.join(__dirname, '../..');
  const actualGuard = hash(fs.readFileSync(path.join(root, 'apps/inference/whisper/audio_guard.py')));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'charts/videoq-inference/files/vllm-audio-wheels.json'), 'utf8'));
  const probe = fs.readFileSync(path.join(__dirname, 'check-vllm-runtime.py'), 'utf8');
  const pin = probe.match(/^REVIEWED_AUDIO_GUARD_SHA256 = "([a-f0-9]{64})"$/m);
  assert.ok(pin, 'Probe must explicitly pin the reviewed production adapter');
  assert.equal(policy.audioGuardSha256, actualGuard);
  assert.equal(lock.runtimeGuardSha256, actualGuard);
  assert.equal(pin[1], actualGuard);
});

test('active exact 9.1 proof accepts only the reviewed masked-image tuples and rejects mutated evidence', () => {
  const evaluate = f => assess(f.report, f.policy, f.native, f.profiles,
    activeNow, f.runtime);
  assert.equal(evaluate(exactMaskedFixture(false)).accepted.length, 11);
  const current = require('../../apps/inference/vllm/security/masked-ffmpeg-20261126-review.json');
  const historical = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,
    'fixtures/vllm-historical/masked-ffmpeg-eec22a49-review.json.txt'), 'utf8'));
  assert.deepEqual(current.rows, historical.rows, 'No CVE/tuple/primary-record expansion');
  assert.equal(current.artifactId, 15080457487);
  assert.equal(current.workflowJobConclusion, 'failure');
  assert.equal(current.nativeStepConclusion, 'success');
  for (const mutate of [
    f => f.runtime = undefined,
    f => f.runtime.status = 'failed',
    f => f.runtime.checks['security.audio'].details.guardSha256 = '0'.repeat(64),
    f => f.runtime.checks['security.servingAudioBoundary'].details.pyavRelease.ffmpegVersion = '9.0.2',
    f => f.runtime.checks['security.servingAudioBoundary'].details.pyavRelease.wheelSha256 = '0'.repeat(64),
    f => f.runtime.checks['security.servingAudioBoundary'].details.validCases.pop(),
    f => f.runtime.checks['security.servingAudioBoundary'].details.pyavWheelMembers['av/filter/graph.abi3.so'] = '0'.repeat(64),
    f => f.runtime.checks['security.servingAudioBoundary'].details.diagnosticImportMaps.afterMediaAudioImport.push('/usr/lib/libswscale.so'),
    f => f.runtime.checks['security.maskedNative'].details.pop(),
    f => f.runtime.checks['security.maskedNativeDenial'].details.absoluteLoadsDenied.pop(),
    f => f.runtime.checks['security.maskedNativeDenial'].details.torchcodec.importsDenied.pop(),
    f => f.native.inventory.kernelHeaders.files[0].mode = 0o755,
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/unmasked/libavcodec.so'),
    f => f.profiles[0][1].spec.template.spec.containers[0].volumeMounts.at(-1).readOnly = false,
    f => f.policy.runtimeProbeSourceSha256 = '0'.repeat(64),
  ]) { const f = exactMaskedFixture(false); mutate(f); assert.throws(() => evaluate(f)); }
  for (const mutate of [
    f => f.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].InstalledVersion = '9.1',
    f => f.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL = 'pkg:generic/ffmpeg@9.1',
  ]) { const f = exactMaskedFixture(false); mutate(f); assert.equal(evaluate(f).blocking.length, 1); }
});

function additionalFindingFixture() {
  const f = exactMaskedFixture(false);
  const kernel = require('../../apps/inference/vllm/security/kernel-20261127-additional-review.json');
  const masked = require('../../apps/inference/vllm/security/masked-ffmpeg-20261127-additional-review.json');
  f.report.Results = [
    {Type: 'ubuntu', Vulnerabilities: kernel.rows.map(row => ({Severity: 'HIGH', VulnerabilityID: row.cve,
      PkgName: row.package, InstalledVersion: row.version, PkgIdentifier: {PURL: row.normalizedPurl}, Locations: [...row.locations]}))},
    {Type: 'binary', Vulnerabilities: masked.rows.map(row => ({Severity: 'HIGH', VulnerabilityID: row.cve,
      PkgName: row.package, InstalledVersion: row.version, PkgIdentifier: {PURL: row.purl}, Locations: [...row.locations]}))},
  ];
  return f;
}
const runAdditional = f => assess(f.report, f.policy, f.native, f.profiles,
  activeNow, f.runtime);

function bluetoothKernelFixture() {
  const f = additionalFindingFixture();
  const review = require('../../apps/inference/vllm/security/kernel-20261202-review.json');
  f.report.Results = [{Type: 'ubuntu', Vulnerabilities: review.rows.map(row => ({Severity: 'HIGH',
    VulnerabilityID: row.cve, PkgName: row.package, InstalledVersion: row.version,
    PkgIdentifier: {PURL: row.normalizedPurl}, Locations: [...row.locations]}))}];
  return f;
}
const runBluetoothKernel = f => assess(f.report, f.policy, f.native, f.profiles,
  activeNow, f.runtime);

test('two Bluetooth kernel findings require exact primary files and current native inventory', () => {
  const f = bluetoothKernelFixture();
  const result = runBluetoothKernel(f);
  assert.deepEqual(result.accepted.map(v => v.VulnerabilityID), ['CVE-2026-99806', 'CVE-2026-99807']);
  assert.equal(result.blocking.length, 0);
  const review = require('../../apps/inference/vllm/security/kernel-20261202-review.json');
  assert.equal(review.workflowRunId, 46628608561);
  assert.equal(review.artifactId, 15478277096);
  assert.ok(review.rows.every(row => JSON.stringify(row.affectedFiles) === JSON.stringify(['net/bluetooth/l2cap_core.c'])));
  assert.equal(f.policy.additionalKernelAffectedFileReview.count, 34);
  assert.equal(f.policy.kernelAffectedFileReview.count, 75);
});

test('Bluetooth review cannot accept unknown tuples, aliases, expired proof or kernel content', () => {
  for (const mutate of [v => v.VulnerabilityID = 'CVE-unreviewed', v => v.InstalledVersion = 'unreviewed',
    v => v.PkgIdentifier.PURL += '&unreviewed=true']) {
    const f = bluetoothKernelFixture(); mutate(f.report.Results[0].Vulnerabilities[0]);
    assert.equal(runBluetoothKernel(f).blocking.length, 1);
  }
  for (const mutate of [
    f => delete f.policy.latestKernelAffectedFileReview,
    f => f.policy.latestKernelAffectedFileReview.sha256 = '0'.repeat(64),
    f => f.policy.latestKernelAffectedFileReview.count = 3,
    f => f.policy.latestKernelAffectedFileReview.file = '../runtime-assessment.json',
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true,
    f => f.native.inventory.kernelHeaders.files[0].path = '/usr/include/net/bluetooth/l2cap_core.c',
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/tmp/unknown'),
    f => { const v = f.report.Results[0].Vulnerabilities[0]; v.Aliases = [v.VulnerabilityID]; v.VulnerabilityID = 'forged-alias'; },
    f => f.policy.expiresAt = '2026-12-03T00:00:00Z',
  ]) { const f = bluetoothKernelFixture(); mutate(f); assert.throws(() => runBluetoothKernel(f)); }
  const f = bluetoothKernelFixture();
  assert.throws(() => assess(f.report, f.policy, f.native, f.profiles, afterActiveExpiry, f.runtime));
});

test('34 additional kernel records and two masked FFmpeg findings require their exact separate reviews', () => {
  const f = additionalFindingFixture();
  const result = runAdditional(f);
  assert.equal(result.accepted.length, 36);
  assert.equal(result.blocking.length, 0);
  assert.equal(new Set(result.accepted.map(v => v.VulnerabilityID)).size, 36);
  const kernel = require('../../apps/inference/vllm/security/kernel-20261127-additional-review.json');
  assert.deepEqual(kernel.rows.find(row => row.cve === 'CVE-2026-99804').affectedFiles, ['io_uring/io-wq.c']);
  assert.equal(kernel.rows.length, 34);
  assert.equal(kernel.sourceCommit, 'b0cd7b5412b9aa02e40e3ab97d536b87dc57f8bc');
  const masked = require('../../apps/inference/vllm/security/masked-ffmpeg-20261127-additional-review.json');
  assert.equal(masked.workflowRunId, 45966108942);
  assert.equal(masked.workflowJobId, 140395168535);
  assert.equal(masked.artifactId, 15183042431);
  assert.equal(masked.nativeStepConclusion, 'success');
  assert.equal(masked.rawAudioMatches, 0);
  assert.equal(masked.rawAudioIgnoredMatches, 0);
  assert.deepEqual(masked.requiredRuntimeChecks, f.runtime.checks);
  // Preserve both older reviews rather than broadening their original tuples.
  assert.equal(f.policy.kernelAffectedFileReview.count, 75);
  assert.equal(f.policy.maskedFfmpegReview.count, 11);
});

test('new CVEs, versions and PURLs cannot inherit either additional review', () => {
  for (const index of [0, 1]) {
    for (const mutate of [v => v.VulnerabilityID = 'CVE-unreviewed', v => v.InstalledVersion = 'unreviewed',
      v => v.PkgIdentifier.PURL = 'pkg:generic/unreviewed@1']) {
      const f = additionalFindingFixture(); mutate(f.report.Results[index].Vulnerabilities[0]);
      assert.equal(runAdditional(f).blocking.length, 1);
    }
    const f = additionalFindingFixture(), finding = f.report.Results[index].Vulnerabilities[0];
    finding.Aliases = [finding.VulnerabilityID]; finding.VulnerabilityID = 'forged-alias';
    assert.throws(() => runAdditional(f));
  }
});

test('additional reviews reject missing proof, changed native mappings, unsafe workloads and altered references', () => {
  for (const mutate of [
    f => delete f.policy.additionalKernelAffectedFileReview,
    f => delete f.policy.kernelAffectedFileReview,
    f => delete f.policy.additionalMaskedFfmpegReview,
    f => f.policy.additionalKernelAffectedFileReview.sha256 = '0'.repeat(64),
    f => f.policy.additionalKernelAffectedFileReview.count = 35,
    f => f.policy.additionalKernelAffectedFileReview.file = '../runtime-assessment.json',
    f => f.policy.additionalMaskedFfmpegReview.sha256 = '0'.repeat(64),
    f => f.policy.additionalMaskedFfmpegReview.count = 3,
    f => f.policy.additionalMaskedFfmpegReview.file = '../runtime-assessment.json',
    f => f.native.inventory.kernelHeaders.files[0].path = '/usr/include/asm-generic/tlb.h',
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true,
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/tmp/injected'),
    f => f.report.Results[1].Vulnerabilities[0].Locations.push('/opt/videoq-audio/unmasked.so'),
    f => f.report.Metadata.ImageConfig.architecture = 'arm64',
    f => f.runtime = undefined,
    f => f.runtime.checks['security.maskedNativeDenial'].details.absoluteLoadsDenied.pop(),
    f => f.runtime.checks['security.servingAudioBoundary'].details.loadedFfmpegLibraries.push('/usr/lib/libavformat.so'),
    f => f.profiles[0][1].spec.template.spec.containers[0].volumeMounts.at(-1).readOnly = false,
    f => f.report.Results[0].ModifiedFindings = [{id: 'suppressed'}],
    f => f.policy.expiresAt = '2026-12-11T00:00:00Z',
  ]) { const f = additionalFindingFixture(); mutate(f); assert.throws(() => runAdditional(f)); }
  const f = additionalFindingFixture();
  // Keep the policy itself valid so only the separate review's start time is exercised.
  f.policy.reviewedAt = new Date(Date.parse(f.policy.reviewedAt) - 86400000).toISOString();
  assert.throws(() => assess(f.report, f.policy, f.native, f.profiles,
    new Date(Date.parse(activePolicy.reviewedAt) - 1000), f.runtime), /not yet valid/);
  assert.throws(() => assess(f.report, f.policy, f.native, f.profiles,
    new Date(f.policy.expiresAt), f.runtime), /expired/);
});

test('the two additional masked image CVEs never waive findings in the loaded audio overlay', () => {
  const f = additionalFindingFixture();
  const findings = f.report.Results[1].Vulnerabilities.map(v => ({...v, InstalledVersion: '9.1',
    PkgIdentifier: {PURL: 'pkg:generic/ffmpeg@9.1'},
    Locations: f.runtime.checks['security.servingAudioBoundary'].details.loadedFfmpegLibraries}));
  const result = require('./check-vllm-scan.cjs').assessAudioRuntime({blocking: findings}, f.policy, f.runtime);
  assert.equal(result.accepted.length, 0);
  assert.equal(result.blocking.length, 2);
});

test('November 28 boxblur review is limited to the exact masked image tuple and current runtime proof', () => {
  const evidence = require('../../apps/inference/vllm/security/masked-ffmpeg-20261128-review.json');
  const make = () => {
    const f = exactMaskedFixture(false);
    f.runtime.checks = structuredClone(evidence.requiredRuntimeChecks);
    f.native.inventory = structuredClone(evidence.nativeInventory);
    f.report.Results = [{ Type: 'binary', Vulnerabilities: evidence.rows.map(row => ({
      Severity: 'HIGH', PkgName: row.package, InstalledVersion: row.version, VulnerabilityID: row.cve,
      PkgIdentifier: { PURL: row.purl }, Locations: [...row.locations],
    })) }];
    return f;
  };
  const run = f => assess(f.report, f.policy, f.native, f.profiles, activeNow, f.runtime);
  assert.equal(run(make()).accepted.length, 1);
  assert.equal(evidence.workflowRunId, 46123718202);
  assert.equal(evidence.artifactId, 15254468052);
  assert.equal(evidence.nativeStepConclusion, 'success');
  assert.equal(evidence.rawImageIgnoredMatches, 0);
  assert.equal(evidence.rawAudioMatches, 0);
  assert.match(evidence.rows[0].affectedSource, /vf_boxblur/);
  for (const mutate of [
    f => delete f.policy.latestMaskedFfmpegReview,
    f => f.policy.latestMaskedFfmpegReview.sha256 = '0'.repeat(64),
    f => f.runtime.checks['security.maskedNativeDenial'].details.absoluteLoadsDenied.pop(),
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/unmasked/libavfilter.so'),
    f => f.runtime.checks['security.servingAudioBoundary'].details.loadedFfmpegLibraries.push('/usr/lib/libavfilter.so'),
  ]) { const f = make(); mutate(f); assert.throws(() => run(f)); }
  for (const mutate of [
    v => v.VulnerabilityID = 'CVE-unreviewed',
    v => v.InstalledVersion = '8.1.2',
    v => v.PkgIdentifier.PURL = 'pkg:generic/ffmpeg@9.1',
  ]) { const f = make(); mutate(f.report.Results[0].Vulnerabilities[0]); assert.equal(run(f).blocking.length, 1); }
  { const f = make(), finding = f.report.Results[0].Vulnerabilities[0]; finding.Aliases = [finding.VulnerabilityID]; finding.VulnerabilityID = 'forged-alias'; assert.throws(() => run(f)); }
  assert.throws(() => { const f = make(); return assess(f.report, f.policy, f.native, f.profiles, afterActiveExpiry, f.runtime); });
});

function restorationKernelFixture() {
  const f = additionalFindingFixture();
  const review = require("../../apps/inference/vllm/security/kernel-20261203-review.json");
  f.report.Results = [{Type: "ubuntu", Vulnerabilities: review.rows.map(row => ({Severity: "HIGH", VulnerabilityID: row.cve, PkgName: row.package, InstalledVersion: row.version, PkgIdentifier: {PURL: row.normalizedPurl}, Locations: [...row.locations]}))}];
  return f;
}
function releaseKernelFixture() {
  const f = additionalFindingFixture();
  const review = require('../../apps/inference/vllm/security/kernel-20261205-review.json');
  f.report.Results = [{Type: 'ubuntu', Vulnerabilities: review.rows.map(row => ({Severity: 'HIGH',
    VulnerabilityID: row.cve, PkgName: row.package, InstalledVersion: row.version,
    PkgIdentifier: {PURL: row.normalizedPurl}, Locations: [...row.locations]}))}];
  return f;
}
const runRelease = f => assess(f.report, f.policy, f.native, f.profiles, activeNow, f.runtime);
test('42 release findings require exact primary records and unchanged header-only inventory', () => {
  const result = runRelease(releaseKernelFixture());
  assert.equal(result.accepted.length, 42);
  assert.equal(result.blocking.length, 0);
});
test('release review rejects absent evidence, changed files, identity, locations and expiry', () => {
  for (const mutate of [
    f => delete f.policy.releaseKernelAffectedFileReview,
    f => f.policy.releaseKernelAffectedFileReview.sha256 = '0'.repeat(64),
    f => f.policy.releaseKernelAffectedFileReview.count = 43,
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true,
    f => f.native.inventory.kernelHeaders.files[0].sha256 = '0'.repeat(64),
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/tmp/unreviewed'),
    f => f.policy.expiresAt = '2026-12-05T13:00:00Z',
  ]) { const f = releaseKernelFixture(); mutate(f); assert.throws(() => runRelease(f)); }
  for (const mutate of [
    f => f.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].InstalledVersion = 'unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL += '&changed=true',
  ]) { const f = releaseKernelFixture(); mutate(f); assert.equal(runRelease(f).blocking.length, 1); }
});
function followupKernelFixture() {
  const f = additionalFindingFixture();
  const review = require('../../apps/inference/vllm/security/kernel-20261209-review.json');
  f.report.Results = [{Type: 'ubuntu', Vulnerabilities: review.rows.map(row => ({Severity: 'HIGH',
    VulnerabilityID: row.cve, PkgName: row.package, InstalledVersion: row.version,
    PkgIdentifier: {PURL: row.normalizedPurl}, Locations: [...row.locations]}))}];
  return f;
}
const runFollowup = f => assess(f.report, f.policy, f.native, f.profiles, activeNow, f.runtime);
test('13 follow-up findings require exact primary records and unchanged header-only inventory', () => {
  const result = runFollowup(followupKernelFixture());
  assert.equal(result.accepted.length, 13);
  assert.equal(result.blocking.length, 0);
});
test('follow-up review rejects absent evidence, changed files, identity, locations and expiry', () => {
  for (const mutate of [
    f => delete f.policy.followupKernelAffectedFileReview,
    f => f.policy.followupKernelAffectedFileReview.sha256 = '0'.repeat(64),
    f => f.policy.followupKernelAffectedFileReview.count = 14,
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true,
    f => f.native.inventory.kernelHeaders.files[0].sha256 = '0'.repeat(64),
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/tmp/unreviewed'),
    f => f.policy.expiresAt = '2026-12-09T00:00:00Z',
  ]) { const f = followupKernelFixture(); mutate(f); assert.throws(() => runFollowup(f)); }
  for (const mutate of [
    f => f.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].InstalledVersion = 'unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL += '&changed=true',
  ]) { const f = followupKernelFixture(); mutate(f); assert.equal(runFollowup(f).blocking.length, 1); }
});
const runRestoration = f => assess(f.report, f.policy, f.native, f.profiles, activeNow, f.runtime);
test("153 exact kernel findings require primary records and actual exported-header content", () => {
  const result = runRestoration(restorationKernelFixture());
  assert.equal(result.accepted.length, 153);
  assert.equal(result.blocking.length, 0);
});
test("restoration review rejects changed identity, missing proof and executable kernel content", () => {
  for (const mutate of [
    f => delete f.policy.restorationKernelAffectedFileReview,
    f => f.policy.restorationKernelAffectedFileReview.sha256 = "0".repeat(64),
    f => f.policy.restorationKernelAffectedFileReview.count = 154,
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true,
    f => f.native.inventory.kernelHeaders.files.find(x => x.path === "/usr/include/linux/bpf.h").sha256 = "0".repeat(64),
    f => f.report.Results[0].Vulnerabilities[0].Locations.push("/tmp/unknown"),
  ]) { const f = restorationKernelFixture(); mutate(f); assert.throws(() => runRestoration(f)); }
  const f = restorationKernelFixture(); f.report.Results[0].Vulnerabilities[0].VulnerabilityID = "CVE-unreviewed";
  assert.equal(runRestoration(f).blocking.length, 1);
});

test("four internal header distinctions require unchanged actual bytes and primary patches", () => {
  const review = require("../../apps/inference/vllm/security/kernel-20261203-review.json");
  const { verifyInternalHeaderProof } = require("./check-vllm-applicability.cjs");
  for (const original of review.rows.filter(row => row.internalHeaderProof)) {
    const path = "include/" + original.internalHeaderProof.headerPath.slice("/usr/include/".length);
    verifyInternalHeaderProof(original, path, review.inventoryFiles);
    for (const mutate of [
      row => row.internalHeaderProof.headerBytes += "tampered",
      row => row.internalHeaderProof.primaryPatch += "tampered",
      row => row.internalHeaderProof.internalAffectedSymbolsAbsent = [],
      row => row.internalHeaderProof.patchUrl += "unreviewed",
      row => row.cve = "CVE-unreviewed",
    ]) { const row = structuredClone(original); mutate(row); assert.throws(() => verifyInternalHeaderProof(row, path, review.inventoryFiles)); }
  }
});

function riskFixture() {
  const f = fixture();
  f.report.Results.push({Type: 'python-pkg', Vulnerabilities: [{PkgName: 'orjson', InstalledVersion: '3.13.0', Severity: 'CRITICAL',
    VulnerabilityID: 'CVE-2026-120506', PkgIdentifier: {PURL: 'pkg:pypi/orjson@3.13.0'}}]});
  f.policy.riskAcceptances = [{vulnerability: 'CVE-2026-120506', package: 'orjson', version: '3.13.0', purl: 'pkg:pypi/orjson@3.13.0',
    status: 'affected_risk_accepted', acceptedBy: 'product owner', tracking: 'https://github.com/videoq-jp/videoq/issues/2230',
    reviewedAt: '2026-11-10T00:00:00Z', expiresAt: '2026-11-20T00:00:00Z', impactStatement: 'Reachable; accepted for a short period', references: ['https://example.test/orjson']}];
  return f;
}
test('risk acceptance keeps an exact reachable finding visible but non-blocking until it lapses', () => {
  const f = riskFixture();
  const result = run(f);
  assert.deepEqual(result.riskAccepted.map(x => x.VulnerabilityID), ['CVE-2026-120506']);
  assert.equal(result.blocking.length, 0);
  assert.ok(!result.accepted.some(x => x.PkgName === 'orjson'), 'Risk-accepted findings are not reported as not_affected');
  assert.throws(() => assess(f.report, f.policy, f.native, f.profiles, new Date('2026-11-20T00:00:00Z')), /expired/);
  assert.throws(() => assess(f.report, f.policy, f.native, f.profiles, new Date('2026-11-09T00:00:00Z')), /expired or not yet valid/);
});
test('risk acceptance requires an exact tuple and never covers other findings', () => {
  for (const [key, value] of [['version', '3.12.0'], ['purl', 'pkg:pypi/orjson@3.12.0'], ['vulnerability', 'CVE-2026-111186']]) {
    const f = riskFixture();
    f.policy.riskAcceptances[0][key] = value;
    assert.equal(run(f).blocking.length, 1, key);
  }
});
test('risk acceptance is bounded to 14 days, the policy expiry, reviewed packages and a tracking issue', () => {
  const cases = [
    [a => { a.reviewedAt = '2026-11-01T00:00:00Z'; a.expiresAt = '2026-11-16T00:00:00Z'; }, /14 days/],
    [(a, p) => { p.expiresAt = '2026-11-15T00:00:00Z'; }, /outlive the policy/],
    [a => { a.tracking = 'TODO'; }, /tracking issue/],
    [a => { a.acceptedBy = ''; }, /owner decision/],
    [a => { a.status = 'not_affected'; }, /affected_risk_accepted|Expected/],
  ];
  for (const [mutate, error] of cases) {
    const f = riskFixture();
    mutate(f.policy.riskAcceptances[0], f.policy);
    assert.throws(() => run(f), error);
  }
  const f = riskFixture();
  f.report.Results.at(-1).Vulnerabilities[0] = {...f.report.Results.at(-1).Vulnerabilities[0], PkgName: 'urllib3', PkgIdentifier: {PURL: 'pkg:pypi/urllib3@3.13.0'}};
  Object.assign(f.policy.riskAcceptances[0], {package: 'urllib3', purl: 'pkg:pypi/urllib3@3.13.0'});
  assert.throws(() => run(f), /limited to reviewed packages/);
});

// 2026-12-24 year-end reviews (run 51601153991, artifact 17775635430).
const yearendNow = new Date('2026-12-25T00:00:00Z');
function yearendKernelFixture() {
  const f = additionalFindingFixture();
  const review = require('../../apps/inference/vllm/security/kernel-20261224-review.json');
  f.report.Results = [{Type: 'ubuntu', Vulnerabilities: review.rows.map(row => ({Severity: 'HIGH',
    VulnerabilityID: row.cve, PkgName: row.package, InstalledVersion: row.version,
    PkgIdentifier: {PURL: row.normalizedPurl}, Locations: [...row.locations]}))}];
  return f;
}
const runYearend = f => assess(f.report, f.policy, f.native, f.profiles, yearendNow, f.runtime);
test('6 year-end KVM findings require exact primary records and unchanged header-only inventory', () => {
  const result = runYearend(yearendKernelFixture());
  assert.equal(result.accepted.length, 6);
  assert.equal(result.blocking.length, 0);
});
test('year-end kernel review rejects absent evidence, changed files, identity, locations and early use', () => {
  for (const mutate of [
    f => delete f.policy.yearendKernelAffectedFileReview,
    f => f.policy.yearendKernelAffectedFileReview.sha256 = '0'.repeat(64),
    f => f.policy.yearendKernelAffectedFileReview.count = 7,
    f => f.native.inventory.kernelHeaders.files[0].sha256 = '0'.repeat(64),
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/tmp/unreviewed'),
  ]) { const f = yearendKernelFixture(); mutate(f); assert.throws(() => runYearend(f)); }
  assert.throws(() => assess(...(f => [f.report, f.policy, f.native, f.profiles, new Date('2026-12-23T00:00:00Z'), f.runtime])(yearendKernelFixture())));
  for (const mutate of [
    f => f.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL += '&changed=true',
  ]) { const f = yearendKernelFixture(); mutate(f); assert.equal(runYearend(f).blocking.length, 1); }
});
test('year-end masked FFmpeg review is limited to the exact masked image tuples and current runtime proof', () => {
  const evidence = require('../../apps/inference/vllm/security/masked-ffmpeg-20261224-review.json');
  const make = () => {
    const f = exactMaskedFixture(false);
    f.runtime.checks = structuredClone(evidence.requiredRuntimeChecks);
    f.native.inventory = structuredClone(evidence.nativeInventory);
    f.report.Results = [{ Type: 'binary', Vulnerabilities: evidence.rows.map(row => ({
      Severity: 'HIGH', PkgName: row.package, InstalledVersion: row.version, VulnerabilityID: row.cve,
      PkgIdentifier: { PURL: row.purl }, Locations: [...row.locations],
    })) }];
    return f;
  };
  const run = f => assess(f.report, f.policy, f.native, f.profiles, yearendNow, f.runtime);
  assert.equal(run(make()).accepted.length, 3);
  assert.equal(evidence.workflowRunId, 51601153991);
  assert.equal(evidence.rawImageIgnoredMatches, 0);
  for (const mutate of [
    f => delete f.policy.yearendMaskedFfmpegReview,
    f => f.policy.yearendMaskedFfmpegReview.sha256 = '0'.repeat(64),
    f => f.runtime.checks['security.maskedNativeDenial'].details.absoluteLoadsDenied.pop(),
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/unmasked/libavformat.so'),
  ]) { const f = make(); mutate(f); assert.throws(() => run(f)); }
  for (const mutate of [v => v.VulnerabilityID = 'CVE-unreviewed', v => v.InstalledVersion = '8.1.2']) {
    const f = make(); mutate(f.report.Results[0].Vulnerabilities[0]); assert.equal(run(f).blocking.length, 1);
  }
});
test('a disabled engine feature is accepted only while no reviewed command enables it', () => {
  const make = () => {
    const f = additionalFindingFixture();
    f.report.Results = [{Type: 'python-pkg', Vulnerabilities: [{Severity: 'HIGH', VulnerabilityID: 'CVE-2026-151508',
      PkgName: 'vllm', InstalledVersion: '0.33.0', PkgIdentifier: {PURL: 'pkg:pypi/vllm@0.33.0'}, Locations: []}]}];
    return f;
  };
  assert.equal(runYearend(make()).accepted.length, 1);
  const enabled = make();
  enabled.policy.allowedArgs = enabled.policy.allowedArgs.map((args, i) => i ? args : [...args, '--speculative-config', '{}']);
  assert.throws(() => runYearend(enabled));
  const empty = make();
  empty.policy.groups.find(g => g.origin === 'disabled-engine-feature').disabledArgs = [];
  assert.throws(() => runYearend(empty));
  const other = make();
  other.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-2026-145037';
  assert.equal(runYearend(other).blocking.length, 1);
});
test('orjson GHSA identifiers repeat the existing acceptance without extending it', () => {
  const policy = require('../../apps/inference/vllm/security/runtime-assessment.json');
  for (const [cve, ghsa] of [['CVE-2026-120506', 'GHSA-x24x-6cph-g679'], ['CVE-2026-111182', 'GHSA-8w9h-qcf8-jg86'], ['CVE-2026-111186', 'GHSA-gxwc-9pfr-x84p']]) {
    const original = policy.riskAcceptances.find(a => a.vulnerability === cve);
    const alias = policy.riskAcceptances.find(a => a.vulnerability === ghsa);
    for (const key of ['package', 'version', 'purl', 'status', 'acceptedBy', 'tracking', 'reviewedAt', 'expiresAt']) assert.equal(alias[key], original[key]);
  }
});
