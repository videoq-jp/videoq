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
    pipVendor: {sha256: 'reviewed-bom'}, python: {msgpack: {version: '1.2.4', modulePath: '/usr/local/lib/python3.14/dist-packages/msgpack/__init__.py'}}}};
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
    r => r.checks['security.dnspython'].details.modulePath = '/usr/local/lib/python3.14/dist-packages/dns/__init__.py',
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
  const directory = '/usr/local/lib/python3.14/dist-packages/mooncake';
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
test('risk acceptance matches a CVE listed in the aliases when grype reports the GHSA as the primary ID', () => {
  const f = riskFixture();
  Object.assign(f.report.Results.at(-1).Vulnerabilities[0], {VulnerabilityID: 'GHSA-x24x-6cph-g679', Aliases: ['CVE-2026-120506', 'GHSA-x24x-6cph-g679']});
  const result = run(f);
  assert.deepEqual(result.riskAccepted.map(x => x.VulnerabilityID), ['GHSA-x24x-6cph-g679']);
  assert.equal(result.blocking.length, 0);
  assert.throws(() => assess(f.report, f.policy, f.native, f.profiles, new Date('2026-11-20T00:00:00Z')), /expired/);
  const other = riskFixture();
  Object.assign(other.report.Results.at(-1).Vulnerabilities[0], {VulnerabilityID: 'GHSA-8w9h-qcf8-jg86', Aliases: ['CVE-2026-111182', 'GHSA-8w9h-qcf8-jg86']});
  assert.equal(run(other).blocking.length, 1);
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

// v0.35.0 image reviews. Fixtures come from the committed review evidence,
// which embeds the actual header inventory, native inventory and runtime proof.
const activePolicy = require('../../apps/inference/vllm/security/runtime-assessment.json');
// Use the latest review time: an additional review can be renewed after the policy.
const reviewTimes = [activePolicy.reviewedAt, ...['kernel-v0.35.0-review.json', 'masked-ffmpeg-v0.35.0-review.json']
  .map(file => require('../../apps/inference/vllm/security/' + file).reviewedAt)].map(Date.parse);
const imageNow = new Date(Math.max(...reviewTimes) + 3600000);
function imageFixture() {
  const f = fixture();
  const policy = structuredClone(activePolicy);
  f.policy = policy;
  const documents = f.profiles[0];
  documents[0].data['wheels.json'] = require('node:fs').readFileSync('charts/videoq-inference/files/vllm-audio-wheels.json', 'utf8');
  documents[1].spec.template.metadata.annotations['videoq.io/audio-lock'] = policy.audioLockSha256;
  const container = documents[1].spec.template.spec.containers[0];
  container.image = policy.image; container.args = policy.allowedArgs[0];
  f.profiles = Array.from({length: 10}, () => structuredClone(documents));
  const masked = require('../../apps/inference/vllm/security/masked-ffmpeg-v0.35.0-review.json');
  f.native = {status: 'passed', inventory: structuredClone(masked.nativeInventory)};
  f.runtime = {status: 'passed', checks: structuredClone(masked.requiredRuntimeChecks)};
  f.report = {Metadata: {RepoDigests: [policy.image], ImageConfig: {architecture: 'amd64', os: 'linux'}}, Results: []};
  return f;
}
const runImage = (f, at = imageNow) => assess(f.report, f.policy, f.native, f.profiles, at, f.runtime);
function kernelImageFixture() {
  const f = imageFixture();
  const review = require('../../apps/inference/vllm/security/kernel-v0.35.0-review.json');
  f.report.Results = [{Type: 'ubuntu', Vulnerabilities: review.rows.map(row => ({Severity: 'HIGH', VulnerabilityID: row.cve,
    PkgName: row.package, InstalledVersion: row.version, PkgIdentifier: {PURL: row.normalizedPurl}, Locations: [...row.locations]}))}];
  return f;
}
test('715 v0.35.0 kernel findings require exact primary records, the actual header inventory and content proofs', () => {
  const result = runImage(kernelImageFixture());
  assert.equal(result.accepted.length, 715);
  assert.equal(result.blocking.length, 0);
  const review = require('../../apps/inference/vllm/security/kernel-v0.35.0-review.json');
  assert.equal(review.rows.filter(row => row.internalHeaderProofs).length, 14);
});
test('v0.35.0 kernel review rejects changed evidence, inventory, proofs, early use and unreviewed identities', () => {
  for (const mutate of [
    f => delete f.policy.imageKernelReview,
    f => f.policy.imageKernelReview.sha256 = '0'.repeat(64),
    f => f.policy.imageKernelReview.count = 637,
    f => f.policy.imageKernelReview.file = '../runtime-assessment.json',
    f => f.native.inventory.kernelHeaders.files[0].sha256 = '0'.repeat(64),
    f => f.native.inventory.kernelHeaders.kernelBinariesOrModules = true,
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/tmp/unreviewed'),
    f => f.policy.osPackages['linux-libc-dev'] = '6.8.0-147.147',
  ]) { const f = kernelImageFixture(); mutate(f); assert.throws(() => runImage(f)); }
  assert.throws(() => runImage(kernelImageFixture(), new Date(Date.parse(activePolicy.reviewedAt) - 60000)));
  for (const mutate of [
    f => f.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'CVE-unreviewed',
    f => f.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL += '&changed=true',
  ]) { const f = kernelImageFixture(); mutate(f); assert.equal(runImage(f).blocking.length, 1); }
  // An alias cannot inherit the exact primary-record review.
  const forged = kernelImageFixture();
  const v = forged.report.Results[0].Vulnerabilities[0]; v.Aliases = [v.VulnerabilityID]; v.VulnerabilityID = 'forged-alias';
  assert.throws(() => runImage(forged), /Exact primary CVE evidence required/);
});
test('an internal-header proof must use the primary fix, the actual exported bytes and the reviewed symbols', () => {
  const {verifyInternalHeaderProof} = require('./check-vllm-applicability.cjs');
  const review = require('../../apps/inference/vllm/security/kernel-v0.35.0-review.json');
  const row = review.rows.find(r => r.cve === 'CVE-2026-143702');
  const files = review.inventoryFiles;
  for (const proof of row.internalHeaderProofs) verifyInternalHeaderProof(row, proof.internalPath, files);
  for (const mutate of [
    r => r.internalHeaderProofs[0].headerBytes += '\nstorage_cookie\n',
    r => r.internalHeaderProofs[0].patchUrl = r.internalHeaderProofs[0].patchUrl.replace('gregkh', 'attacker'),
    r => r.internalHeaderProofs[0].internalAffectedSymbolsAbsent = ['storage_cookie'],
    r => r.internalHeaderProofs[0].primaryPatch = r.internalHeaderProofs[0].primaryPatch.replace(/^From [a-f0-9]{40}/, 'From ' + '0'.repeat(40)),
    r => { r.internalHeaderProofs = []; },
  ]) {
    const copy = structuredClone(row); mutate(copy);
    assert.throws(() => verifyInternalHeaderProof(copy, 'include/linux/bpf.h', files));
  }
});
function maskedImageFixture() {
  const f = imageFixture();
  const review = require('../../apps/inference/vllm/security/masked-ffmpeg-v0.35.0-review.json');
  f.report.Results = [{Type: 'binary', Vulnerabilities: review.rows.map(row => ({Severity: 'HIGH', VulnerabilityID: row.cve,
    PkgName: row.package, InstalledVersion: row.version, PkgIdentifier: {PURL: row.purl}, Locations: [...row.locations]}))}];
  return f;
}
test('113 masked FFmpeg findings require the exact runtime proof and masked locations', () => {
  const result = runImage(maskedImageFixture());
  assert.equal(result.accepted.length, 113);
  for (const mutate of [
    f => delete f.policy.imageMaskedFfmpegReview,
    f => f.policy.imageMaskedFfmpegReview.sha256 = '0'.repeat(64),
    f => f.runtime.checks['security.maskedNativeDenial'].details.absoluteLoadsDenied.pop(),
    f => f.runtime.checks['security.servingAudioBoundary'].details.loadedFfmpegLibraries.push('/usr/lib/libavformat.so'),
    f => f.runtime.status = 'failed',
    f => f.report.Results[0].Vulnerabilities[0].Locations.push('/unmasked/libavformat.so'),
    f => f.native.inventory.packages.apt = 'changed',
  ]) { const f = maskedImageFixture(); mutate(f); assert.throws(() => runImage(f)); }
  for (const mutate of [v => v.VulnerabilityID = 'CVE-unreviewed', v => v.InstalledVersion = '9.0.3']) {
    const f = maskedImageFixture(); mutate(f.report.Results[0].Vulnerabilities[0]); assert.equal(runImage(f).blocking.length, 1);
  }
});
test('urllib3 1.26.13 is accepted only while the probe proves the locked 2.8.0 overlay is imported', () => {
  const make = () => {
    const f = imageFixture();
    const group = f.policy.groups.find(g => g.origin === 'runtime-overlay');
    f.report.Results = [{Type: 'python-pkg', Vulnerabilities: group.vulnerabilities.map(id => ({Severity: 'HIGH', VulnerabilityID: id,
      PkgName: 'urllib3', InstalledVersion: '1.26.13', PkgIdentifier: {PURL: 'pkg:pypi/urllib3@1.26.13'}, Locations: []}))}];
    return f;
  };
  assert.equal(runImage(make()).accepted.length, 7);
  for (const mutate of [
    f => f.runtime.checks['security.urllib3'].status = 'failed',
    f => f.runtime.checks['security.urllib3'].details.version = '1.26.13',
    f => f.runtime.checks['security.urllib3'].details.modulePath = '/usr/local/lib/python3.14/dist-packages/urllib3/__init__.py',
    f => f.runtime.checks.audioLock.details = 'old-lock',
    f => f.policy.groups.find(g => g.origin === 'runtime-overlay').replacement.check = 'security.audio',
  ]) { const f = make(); mutate(f); assert.throws(() => runImage(f)); }
  const other = make(); other.report.Results[0].Vulnerabilities[0].VulnerabilityID = 'GHSA-unreviewed';
  assert.equal(runImage(other).blocking.length, 1);
});
test('the pre-exact kernel-headers origin and vLLM/transformers waivers are gone from the v0.35.0 policy', () => {
  assert.ok(!activePolicy.groups.some(g => g.origin === 'kernel-headers'));
  // vLLM itself may only be covered by a disabled-engine-feature review of the exact pinned version.
  assert.ok(!activePolicy.groups.some(g => (g.packages.vllm && g.origin !== 'disabled-engine-feature') || g.packages.transformers || g.packages.dnspython));
  assert.ok(activePolicy.groups.filter(g => g.packages.vllm).every(g => g.packages.vllm.version === activePolicy.runtimePython?.vllm || g.packages.vllm.version === '0.35.0'));
  const f = imageFixture();
  f.policy.groups.push({type: 'ubuntu', origin: 'kernel-headers', status: 'not_affected', impactStatement: 'legacy', references: ['x'],
    vulnerabilities: ['CVE-legacy'], packages: {'linux-libc-dev': {version: '6.8.0-155.155', purl: 'pkg:deb/ubuntu/linux-libc-dev@6.8.0-155.155?arch=amd64&distro=ubuntu-24.04'}}});
  f.report.Results = [{Type: 'ubuntu', Vulnerabilities: [{Severity: 'HIGH', VulnerabilityID: 'CVE-legacy', PkgName: 'linux-libc-dev',
    InstalledVersion: '6.8.0-155.155', PkgIdentifier: {PURL: 'pkg:deb/ubuntu/linux-libc-dev@6.8.0-155.155?arch=amd64&distro=ubuntu-24.04'}, Locations: []}]}];
  assert.throws(() => runImage(f));
});
test('a disabled engine feature is accepted only while no reviewed command enables it', () => {
  const make = () => {
    const f = imageFixture();
    f.policy.groups.push({type: 'python-pkg', origin: 'disabled-engine-feature', status: 'not_affected', impactStatement: 'Needs --speculative-config',
      references: ['https://example.test'], vulnerabilities: ['CVE-feature'], disabledArgs: ['--speculative-config'],
      packages: {vllm: {version: '0.35.0', purl: 'pkg:pypi/vllm@0.35.0'}}});
    f.report.Results = [{Type: 'python-pkg', Vulnerabilities: [{Severity: 'HIGH', VulnerabilityID: 'CVE-feature',
      PkgName: 'vllm', InstalledVersion: '0.35.0', PkgIdentifier: {PURL: 'pkg:pypi/vllm@0.35.0'}, Locations: []}]}];
    return f;
  };
  assert.equal(runImage(make()).accepted.length, 1);
  const enabled = make();
  enabled.policy.allowedArgs = enabled.policy.allowedArgs.map((args, i) => i ? args : [...args, '--speculative-config', '{}']);
  assert.throws(() => runImage(enabled));
  const empty = make(); empty.policy.groups.at(-1).disabledArgs = [];
  assert.throws(() => runImage(empty));
});
test('scale-out and P2P advisories are accepted only without the enabling arguments or environment', () => {
  const group = activePolicy.groups.find(g => g.vulnerabilities.includes('GHSA-2rf8-f35p-g6xh'));
  assert.deepEqual(group.vulnerabilities, ['GHSA-2rf8-f35p-g6xh', 'GHSA-h27m-wg45-v2gf']);
  assert.equal(group.origin, 'disabled-engine-feature');
  assert.deepEqual(group.disabledArgs, ['--enable-scale-out', '--tokens-only', '--kv-transfer-config', '--kv-offloading-size']);
  assert.deepEqual(group.disabledEnv, ['VLLM_SERVER_DEV_MODE']);
  const make = () => {
    const f = imageFixture();
    f.policy.groups = f.policy.groups.filter(g => !g.vulnerabilities.includes('GHSA-2rf8-f35p-g6xh'));
    f.policy.groups.push(structuredClone(group));
    f.report.Metadata.ImageConfig = {config: {Env: ['PATH=/usr/bin', 'UV_LINK_MODE=copy']}};
    f.report.Results = ['GHSA-2rf8-f35p-g6xh', 'GHSA-h27m-wg45-v2gf'].map(id => ({Type: 'python-pkg', Vulnerabilities: [{Severity: 'HIGH', VulnerabilityID: id,
      PkgName: 'vllm', InstalledVersion: '0.35.0', PkgIdentifier: {PURL: 'pkg:pypi/vllm@0.35.0'}, Locations: []}]}));
    return f;
  };
  assert.equal(runImage(make()).accepted.length, 2);
  for (const arg of group.disabledArgs) {
    for (const extra of [[arg], [arg, '{}'], [arg + '=1']]) {
      const f = make();
      f.policy.allowedArgs = f.policy.allowedArgs.map((args, i) => i ? args : [...args, ...extra]);
      assert.throws(() => runImage(f), undefined, arg);
    }
  }
  const imageEnv = make(); imageEnv.report.Metadata.ImageConfig.config.Env.push('VLLM_SERVER_DEV_MODE=1');
  assert.throws(() => runImage(imageEnv), /image enables/);
  const noImageEnv = make(); delete noImageEnv.report.Metadata.ImageConfig;
  assert.throws(() => runImage(noImageEnv), /Image environment/);
  const unknownEnv = make(); unknownEnv.policy.groups.at(-1).disabledEnv = ['VLLM_OTHER'];
  assert.throws(() => runImage(unknownEnv));
  const emptyEnv = make(); emptyEnv.policy.groups.at(-1).disabledEnv = [];
  assert.throws(() => runImage(emptyEnv));
  const otherVersion = make(); otherVersion.report.Results[0].Vulnerabilities[0].InstalledVersion = '0.36.0';
  otherVersion.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL = 'pkg:pypi/vllm@0.36.0';
  const unmatched = runImage(otherVersion);
  assert.equal(unmatched.accepted.length, 1);
  assert.deepEqual(unmatched.blocking.map(f => f.InstalledVersion), ['0.36.0']);
});
test('no rendered vLLM workload may set VLLM_SERVER_DEV_MODE', () => {
  const f = imageFixture();
  const docs = f.profiles[0];
  const container = docs.find(d => d?.kind === 'Deployment' && d.spec.template.spec.containers.some(c => c.image === f.policy.image))
    .spec.template.spec.containers.find(c => c.image === f.policy.image);
  container.env.push({name: 'VLLM_SERVER_DEV_MODE', value: '1'});
  assert.throws(() => runImage(f), /reviewed-disabled engine feature/);
});
test('orjson 3.13.0 is accepted only while the probe proves the locked pure-Python overlay replaces it', () => {
  // No fixed orjson exists; the overlay is a stand-in, not a patched release,
  // and the six findings are no longer risk-accepted.
  assert.equal(activePolicy.riskAcceptances, undefined);
  const group = activePolicy.groups.find(g => g.origin === 'runtime-overlay' && g.packages.orjson);
  assert.deepEqual([...group.vulnerabilities].sort(), ['CVE-2026-111182', 'CVE-2026-111186', 'CVE-2026-120506',
    'GHSA-8w9h-qcf8-jg86', 'GHSA-gxwc-9pfr-x84p', 'GHSA-x24x-6cph-g679']);
  assert.deepEqual(group.replacement, {name: 'orjson', version: 'videoq-overlay-1', modulePath: '/opt/videoq-audio/orjson/__init__.py', check: 'security.orjson'});
  assert.match(group.impactStatement, /not a fixed orjson/);
  const lock = JSON.parse(require('node:fs').readFileSync('charts/videoq-inference/files/vllm-audio-wheels.json', 'utf8'));
  const overlay = hash(require('node:fs').readFileSync('apps/inference/whisper/orjson_overlay.py'));
  assert.equal(lock.orjsonOverlaySha256, overlay);
  const make = () => {
    const f = imageFixture();
    f.report.Results = [{Type: 'python-pkg', Vulnerabilities: group.vulnerabilities.map(id => ({Severity: 'CRITICAL', VulnerabilityID: id,
      PkgName: 'orjson', InstalledVersion: '3.13.0', PkgIdentifier: {PURL: 'pkg:pypi/orjson@3.13.0'}, Locations: []}))}];
    return f;
  };
  const result = runImage(make());
  assert.equal(result.accepted.length, 6);
  assert.equal(result.riskAccepted.length, 0);
  assert.equal(make().runtime.checks['security.orjson'].details.sha256, overlay);
  for (const mutate of [
    f => f.runtime.checks['security.orjson'].status = 'failed',
    f => f.runtime.checks['security.orjson'].details.version = '3.13.0',
    f => f.runtime.checks['security.orjson'].details.modulePath = '/usr/local/lib/python3.14/dist-packages/orjson/__init__.py',
    f => f.runtime.checks.audioLock.details = 'old-lock',
  ]) { const f = make(); mutate(f); assert.throws(() => runImage(f)); }
  const other = make(); other.report.Results[0].Vulnerabilities[0].InstalledVersion = '3.13.1';
  other.report.Results[0].Vulnerabilities[0].PkgIdentifier.PURL = 'pkg:pypi/orjson@3.13.1';
  assert.equal(runImage(other).blocking.length, 1);
});
