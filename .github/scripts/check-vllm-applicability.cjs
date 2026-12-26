// Evaluate exact findings only after verifying the image's actual files and workload.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const checksum = value => createHash('sha256').update(value).digest('hex');

const nativeMasks = Object.freeze(['PyNvVideoCodec', 'opencv_python_headless.libs', 'mooncake', 'torchcodec']
  .map(name => '/usr/local/lib/python3.14/dist-packages/' + name));
function verifyWorkload(documents, policy) {
  assert.deepEqual(policy.maskedNativeDirectories, nativeMasks, 'All four exact production native masks are required');
  let servers = 0;
  const lock = documents.find(d => d.kind === 'ConfigMap' && d.data?.['wheels.json']);
  assert.ok(lock, 'Missing runtime audio lock');
  assert.equal(checksum(lock.data['wheels.json']), policy.audioLockSha256);
  for (const deployment of documents.filter(d => d.kind === 'Deployment')) {
    const pod = deployment.spec.template.spec;
    for (const init of pod.initContainers || []) assert.notEqual(init.image, policy.image, 'Do not use the assessed engine for setup');
    if (policy.maskedNativeDirectories) {
      for (const participant of [...(pod.initContainers || []), ...pod.containers]) {
        for (const mount of participant.volumeMounts || []) {
          if (mount.name !== 'unused-native') continue;
          assert.equal(participant.image, policy.image, 'Other containers cannot write native masks');
          assert.equal(mount.readOnly, true);
          assert.ok(policy.maskedNativeDirectories.includes(mount.mountPath));
        }
      }
    }
    for (const container of pod.containers) {
      if (container.image !== policy.image) continue;
      servers++;
      assert.equal(pod.automountServiceAccountToken, false);
      assert.equal(pod.hostNetwork, undefined);
      assert.equal(pod.securityContext.runAsNonRoot, true);
      assert.equal(pod.securityContext.runAsUser, 10001);
      assert.equal(pod.securityContext.seccompProfile.type, 'RuntimeDefault');
      assert.equal(deployment.spec.template.metadata.annotations['videoq.io/audio-lock'], policy.audioLockSha256);
      assert.deepEqual(container.command, ['vllm', 'serve']);
      assert.ok(policy.allowedArgs.some(args => JSON.stringify(args) === JSON.stringify(container.args)), 'Unreviewed engine command arguments');
      assert.equal(container.lifecycle, undefined);
      assert.equal(container.envFrom, undefined);
      assert.equal(container.securityContext.runAsUser, undefined);
      assert.equal(container.securityContext.privileged, undefined);
      assert.equal(container.securityContext.allowPrivilegeEscalation, false);
      assert.equal(container.securityContext.readOnlyRootFilesystem, true);
      assert.deepEqual(container.securityContext.capabilities, {drop: ['ALL']});
      for (const [key, value] of [['HF_HUB_OFFLINE', '1'], ['HOME', '/tmp'], ['PYTHONPATH', '/opt/videoq-audio']]) {
        assert.equal(container.env.find(e => e.name === key)?.value, value);
      }
      const alias = container.args[container.args.indexOf("--served-model-name") + 1];
      assert.equal(container.env.find(e => e.name === "TORCHDYNAMO_DISABLE")?.value,
        policy.runtimeEnv?.[alias]?.TORCHDYNAMO_DISABLE);
      assert.ok(!container.env.some(e => /^(LD_|BASH_ENV|ENV$|PYTHONSTARTUP)/.test(e.name)));
      // Environment that enables engine features reviewed as disabled (see disabled-engine-feature).
      assert.ok(!container.env.some(e => forbiddenEngineEnv.includes(e.name)), 'A rendered workload enables a reviewed-disabled engine feature');
      if (policy.maskedNativeDirectories) {
        assert.deepEqual(pod.volumes.find(v => v.name === 'unused-native'), {name: 'unused-native', emptyDir: {sizeLimit: '1Mi'}});
      }
      assert.deepEqual(container.volumeMounts, [
        {name: 'models', mountPath: '/models', readOnly: true},
        {name: 'tmp', mountPath: '/tmp'},
        {name: 'shm', mountPath: '/dev/shm'},
        {name: 'vllm-audio', mountPath: '/opt/videoq-audio', readOnly: true},
        ...(policy.maskedNativeDirectories || []).map(mountPath => ({name: 'unused-native', mountPath, readOnly: true})),
      ]);
      assert.deepEqual(pod.volumes.find(v => v.name === 'tmp'), {name: 'tmp', emptyDir: {sizeLimit: '4Gi'}});
    }
  }
  assert.ok(servers > 0, 'No assessed vLLM servers rendered');
}

function verifyAdditionalReviewTime(evidence, policy, now) {
  const reviewed = Date.parse(evidence.reviewedAt), expires = Date.parse(evidence.expiresAt);
  assert.equal(evidence.expiresAt, policy.expiresAt, 'Renewing the policy also requires renewing the exact additional reviews');
  assert.ok(Number.isFinite(reviewed) && Number.isFinite(expires));
  assert.ok(now >= reviewed && now < expires && expires - reviewed <= 30 * 86400000, 'Additional review expired or not yet valid');
}

// v0.35.0 image (Python 3.14, linux-libc-dev 6.8.0-155.155). Each review is bound
// to this exact image, its actual inventory and runtime proof; earlier image
// reviews are history and cannot be reused.
const imageKernelReviewFile = 'kernel-v0.35.0-review.json';
const imageMaskedFfmpegReviewFile = 'masked-ffmpeg-v0.35.0-review.json';
const primaryUrl = (commit, cve) => {
  const [, year, number] = cve.split('-');
  return `https://raw.githubusercontent.com/CVEProject/cvelistV5/${commit}/cves/${year}/${number.slice(0, -3)}xxx/${cve}.json`;
};
function verifyPrimaryRecord(row, commit) {
  assert.match(commit, /^[a-f0-9]{40}$/);
  assert.equal(checksum(row.primaryRecord), row.primarySha256);
  assert.equal(row.primaryUrl, primaryUrl(commit, row.cve));
  const record = JSON.parse(row.primaryRecord);
  assert.equal(record.cveMetadata.cveId, row.cve);
  assert.equal(record.cveMetadata.state, 'PUBLISHED');
  return record;
}
function readReview(policy, key, file, now) {
  const reference = policy[key];
  assert.equal(reference?.file, file);
  const bytes = readFileSync(join(__dirname, '../../apps/inference/vllm/security', file));
  assert.equal(checksum(bytes), reference.sha256);
  const evidence = JSON.parse(bytes);
  verifyAdditionalReviewTime(evidence, policy, now);
  assert.equal(evidence.image, policy.image);
  assert.equal(evidence.rows.length, reference.count);
  return evidence;
}

// Internal kernel headers whose exported namesake is installed. The reviewer
// pins identifiers changed by the primary fix in that header; each must be in
// the fix and absent from the actual exported header bytes.
const internalHeaderSymbols = Object.freeze({
  'CVE-2024-58100': {'include/linux/bpf.h': ["tail_call_reachable", "changes_pkt_data"]},
  'CVE-2025-71202': {'include/linux/iommu.h': ["iommu_mm_data", "sva_domains"]},
  'CVE-2026-139204': {'include/linux/btf.h': ["KF_ITER_RET_INDEPENDENT", "KF_PERFMON"]},
  'CVE-2026-139296': {'include/linux/bpf.h': ["struct bpf_map {", "was_inner_map", "sleepable_refcnt"]},
  'CVE-2026-139304': {'include/linux/bpf.h': ["bpf_func_context", "bpf_func_info_aux", "BPF_FUNC_CTX_CNT"]},
  'CVE-2026-139308': {'include/linux/bpf.h': ["bpf_prog_dev_bound_moved", "bpf_prog_dev_bound_inherit"]},
  'CVE-2026-143240': {'include/linux/tcp.h': ["rcv_rtt_last_tsecr", "rcv_collapse_credit"]},
  'CVE-2026-143276': {'include/linux/tcp.h': ["syn_tos", "syn_flowlabel"]},
  'CVE-2026-143466': {'include/linux/net.h': ["struct proto_ops", "IPV6_ADDRFORM"]},
  'CVE-2026-143702': {'include/linux/bpf.h': ["storage_cookie", "attach_func_proto"], 'include/linux/btf.h': ["btf_fops", "btf_get_name"]},
  'CVE-2026-64078': {'include/linux/netfilter/x_tables.h': ["xt_table_info", "newinfo"]},
  'CVE-2026-74314': {'include/linux/bpf.h': ["bpf_obj_free_timer", "bpf_obj_free_workqueue", "btf_record"]},
  'CVE-2026-98799': {'include/linux/bpf.h': ["BPF_TRAMP_F_INDIRECT", "__bpf_prog_enter"]},
  'CVE-2026-98800': {'include/linux/bpf.h': ["offload_requested", "attach_tracing_prog"]}
});
function verifyInternalHeaderProof(row, path, files) {
  const proof = (row.internalHeaderProofs || []).find(p => p.internalPath === path);
  assert.ok(proof, 'Internal-header collision requires explicit content proof');
  const symbols = internalHeaderSymbols[row.cve]?.[path];
  assert.ok(symbols?.length, 'Internal-header proof needs reviewed symbols');
  assert.equal(proof.headerPath, '/usr/include/' + path.slice(8));
  assert.equal(checksum(proof.headerBytes), proof.headerSha256);
  assert.equal(files.find(file => file.path === proof.headerPath)?.sha256, proof.headerSha256);
  assert.equal(checksum(proof.primaryPatch), proof.patchSha256);
  const record = JSON.parse(row.primaryRecord);
  const commit = proof.primaryPatch.match(/^From ([a-f0-9]{40}) /)?.[1];
  assert.ok(commit && record.containers.cna.references.some(ref => ref.url === 'https://git.kernel.org/stable/c/' + commit));
  assert.equal(proof.patchUrl, 'https://github.com/gregkh/linux/commit/' + commit + '.patch');
  const hunk = proof.primaryPatch.split('diff --git a/' + path + ' b/' + path)[1]?.split('\ndiff --git')[0];
  assert.ok(hunk, 'The primary fix must change the internal header');
  assert.deepEqual(proof.internalAffectedSymbolsAbsent, symbols);
  for (const symbol of symbols) {
    assert.ok(hunk.includes(symbol));
    assert.ok(!proof.headerBytes.includes(symbol));
  }
}

function verifyImageKernelReview(policy, files, now) {
  const evidence = readReview(policy, 'imageKernelReview', imageKernelReviewFile, now);
  assert.equal(evidence.inventorySha256, policy.kernelHeaderInventorySha256);
  assert.equal(new Set(evidence.rows.map(row => row.cve)).size, evidence.rows.length);
  assert.deepEqual(files, [...evidence.inventoryFiles].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const paths = new Set(files.map(file => file.path));
  for (const row of evidence.rows) {
    const record = verifyPrimaryRecord(row, evidence.sourceCommit);
    const affected = [...new Set(record.containers.cna.affected.flatMap(product => product.programFiles || []))].sort();
    assert.deepEqual(affected, row.affectedFiles);
    assert.ok(affected.length);
    assert.equal(row.classification, 'kernel_implementation_absent_from_user_space_header_package');
    assert.equal(row.package, 'linux-libc-dev');
    assert.equal(row.version, policy.osPackages['linux-libc-dev']);
    assert.equal(row.normalizedPurl, `pkg:deb/ubuntu/linux-libc-dev@${row.version}?arch=amd64&distro=ubuntu-24.04`);
    assert.equal(row.rawGrypePurl, row.normalizedPurl + '&upstream=linux');
    const collisions = [];
    for (const path of affected) {
      assert.match(path, /^(?:arch|block|crypto|drivers|fs|include|io_uring|kernel|lib|mm|net|sound|virt|Documentation|tools|security)\//);
      assert.ok(!path.includes('..') && !path.includes('/uapi/'));
      assert.ok(!paths.has('/usr/include/' + path));
      if (path.startsWith('include/') && paths.has('/usr/include/' + path.slice(8))) {
        collisions.push(path);
        verifyInternalHeaderProof(row, path, files);
      }
    }
    assert.deepEqual((row.internalHeaderProofs || []).map(p => p.internalPath).sort(), collisions.sort(), 'Proofs only for actual collisions');
  }
  return evidence.rows;
}

function verifyImageMaskedFfmpegReview(policy, report, native, runtime, now) {
  const evidence = readReview(policy, 'imageMaskedFfmpegReview', imageMaskedFfmpegReviewFile, now);
  assert.equal(evidence.platform, 'linux/amd64');
  assert.equal(report.Metadata.ImageConfig.architecture, 'amd64');
  assert.equal(report.Metadata.ImageConfig.os, 'linux');
  assert.equal(evidence.probeSourceSha256, policy.runtimeProbeSourceSha256);
  assert.equal(evidence.inventoryProbeSourceSha256, policy.inventoryProbeSourceSha256);
  assert.equal(checksum(readFileSync(join(__dirname, 'check-vllm-runtime.py'))), evidence.probeSourceSha256);
  assert.equal(checksum(readFileSync(join(__dirname, 'check-vllm-inventory.py'))), evidence.inventoryProbeSourceSha256);
  assert.equal(native.status, 'passed');
  assert.deepEqual(native.inventory, evidence.nativeInventory);
  assert.equal(runtime?.status, 'passed');
  // A copied JSON file is not authentication: obtain it from the workflow artifact.
  assert.deepEqual(runtime.checks, evidence.requiredRuntimeChecks);
  const denial = runtime.checks['security.maskedNativeDenial'].details;
  const boundary = runtime.checks['security.servingAudioBoundary'].details;
  assert.deepEqual(runtime.checks['security.maskedNative'].details, nativeMasks);
  assert.equal(boundary.nativeFilterTraceComplete, false);
  assert.deepEqual(boundary.loadedFfmpegLibraries, denial.loadedFfmpeg);
  assert.ok(denial.loadedFfmpeg.length);
  for (const path of denial.loadedFfmpeg) {
    assert.ok(path.startsWith('/opt/videoq-audio/'));
    assert.match(boundary.pyavWheelMembers[path.slice('/opt/videoq-audio/'.length)], /^[a-f0-9]{64}$/);
  }
  assert.ok(denial.absoluteLoadsDenied.length && denial.absoluteLoadsDenied.every(path => nativeMasks.slice(0, 2).some(mask => path.startsWith(mask + '/'))));
  assert.equal(new Set(evidence.rows.map(row => row.cve + '@' + row.version)).size, evidence.rows.length);
  for (const row of evidence.rows) {
    assert.equal(row.package, 'ffmpeg');
    assert.equal(row.purl, 'pkg:generic/ffmpeg@' + row.version);
    verifyPrimaryRecord(row, evidence.primarySourceCommit);
    assert.ok(row.locations.length && row.locations.every(path => denial.absoluteLoadsDenied.includes(path)));
  }
  return evidence.rows;
}

function assess(report, policy, native, profiles, now = new Date(), runtime) {
  assert.equal(policy.status, 'not_affected');
  assert.ok(policy.owner && policy.scope && policy.references.length);
  const reviewed = Date.parse(policy.reviewedAt), expires = Date.parse(policy.expiresAt);
  assert.ok(Number.isFinite(reviewed) && Number.isFinite(expires));
  assert.ok(now >= reviewed && now < expires && expires - reviewed <= 30 * 86400000, 'Assessment expired or invalid');
  assert.ok(report.Metadata.RepoDigests.includes(policy.image));
  assert.equal(native.status, 'passed', 'Actual image inventory must be verified');
  const actual = native.inventory;
  assert.deepEqual(actual.os, policy.os);
  assert.deepEqual(actual.packages, policy.osPackages);
  assert.equal(actual.kernelHeaders.inventorySha256, policy.kernelHeaderInventorySha256);
  assert.equal(actual.kernelHeaders.count, policy.kernelHeaderCount);
  assert.equal(actual.kernelHeaders.files.length, policy.kernelHeaderCount);
  const files = actual.kernelHeaders.files.map(f => ({mode: f.mode, path: f.path, sha256: f.sha256})).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  assert.equal(checksum(JSON.stringify(files)), policy.kernelHeaderInventorySha256, 'Header inventory checksum must match its actual entries');
  assert.equal(actual.kernelHeaders.kernelBinariesOrModules, false);
  assert.equal(new Set(files.map(file => file.path)).size, files.length);
  for (const file of files) {
    assert.ok((file.path.startsWith('/usr/include/') && file.path.endsWith('.h')) || file.path.startsWith('/usr/share/doc/linux-libc-dev/'));
    assert.ok(!file.path.includes('..'));
    assert.ok(Number.isSafeInteger(file.mode) && file.mode >= 0 && file.mode <= 0o777 && !(file.mode & 0o111));
    assert.match(file.sha256, /^[a-f0-9]{64}$/);
  }
  assert.equal(actual.pipVendor.sha256, policy.pipVendorBomSha256);
  for (const [name, version] of Object.entries(policy.runtimePython)) {
    assert.equal(actual.python[name].version, version);
    assert.ok(actual.python[name].modulePath.startsWith('/usr/local/lib/python3.14/dist-packages/'));
    assert.ok(!actual.python[name].modulePath.includes('/pip/_vendor/'));
  }
  assert.equal(profiles.length, 10, 'Review all five NVIDIA profiles before and after offline provisioning');
  profiles.forEach(documents => verifyWorkload(documents, policy));
  const accepted = [], riskAccepted = [], blocking = [];
  let kernelRows, maskedFfmpegRows;
  for (const result of report.Results) {
    assert.ok(!result.ModifiedFindings?.length && !result.ExperimentalModifiedFindings?.length, 'Use unsuppressed raw findings');
    for (const finding of result.Vulnerabilities || []) {
      if (!['HIGH', 'CRITICAL', 'UNKNOWN'].includes(finding.Severity)) continue;
      const group = policy.groups.find(group => group.type === result.Type && group.vulnerabilities.some(id => [finding.VulnerabilityID, ...(finding.Aliases || [])].includes(id))
        && group.packages[finding.PkgName]?.version === finding.InstalledVersion
        && group.packages[finding.PkgName]?.purl === finding.PkgIdentifier?.PURL);
      if (group) {
        assert.equal(group.status, 'not_affected');
        assert.ok(group.impactStatement && group.references.length);
        assert.ok(['unused-tools', 'openssl-unused-protocol', 'pip-vendor', 'runtime-overlay', 'masked-native', 'kernel-headers-exact-files', 'disabled-engine-feature'].includes(group.origin));
      }
      if (group?.origin === 'kernel-headers-exact-files') {
        kernelRows ||= verifyImageKernelReview(policy, files, now);
        const row = kernelRows.find(row => row.cve === finding.VulnerabilityID);
        assert.ok(row, 'Exact primary CVE evidence required; aliases cannot extend this review');
        assert.equal(finding.PkgName, row.package);
        assert.equal(finding.InstalledVersion, row.version);
        assert.equal(finding.PkgIdentifier.PURL, row.normalizedPurl);
        assert.deepEqual([...finding.Locations].sort(), row.locations);
      }
      if (group?.origin === 'masked-native' && group.exactFindingReview) {
        maskedFfmpegRows ||= verifyImageMaskedFfmpegReview(policy, report, native, runtime, now);
        const row = maskedFfmpegRows.find(row => row.cve === finding.VulnerabilityID && row.version === finding.InstalledVersion);
        assert.ok(row, 'Exact reviewed CVE required; aliases cannot extend masked-library review');
        assert.equal(finding.PkgName, row.package);
        assert.equal(finding.PkgIdentifier.PURL, row.purl);
        assert.deepEqual([...finding.Locations].sort(), [...row.locations].sort());
      }
      if (group?.origin === 'masked-native') {
        assert.equal(runtime?.status, 'passed');
        assert.equal(runtime.checks?.['security.maskedNative']?.status, 'passed');
        assert.deepEqual(runtime.checks['security.maskedNative'].details, policy.maskedNativeDirectories);
        assert.deepEqual([...finding.Locations].sort(), [...group.packages[finding.PkgName].locations].sort());
        assert.ok(finding.Locations.length && finding.Locations.every(path => policy.maskedNativeDirectories.some(directory => path.startsWith(directory + '/'))));
      }
      if (group?.origin === 'disabled-engine-feature') {
        // The vulnerable engine path is reachable only through the listed
        // arguments. verifyWorkload already pins every rendered command to
        // allowedArgs, so none of them may enable that feature.
        assert.ok(group.disabledArgs?.length && group.disabledArgs.every(arg => /^--[a-z0-9-]+$/.test(arg)));
        assert.ok(policy.allowedArgs.every(args => args.every(arg => !group.disabledArgs.some(disabled => arg === disabled || arg.startsWith(disabled + '=')))),
          'A reviewed command enables the vulnerable engine feature');
        if (group.disabledEnv !== undefined) {
          // Each listed variable must be one verifyWorkload rejects on every
          // rendered container, and the scanned image must not set it either.
          assert.ok(Array.isArray(group.disabledEnv) && group.disabledEnv.length && group.disabledEnv.every(name => forbiddenEngineEnv.includes(name)));
          const imageEnv = report.Metadata.ImageConfig?.config?.Env;
          assert.ok(Array.isArray(imageEnv), 'Image environment is required to review disabled engine settings');
          assert.ok(!imageEnv.some(entry => group.disabledEnv.some(name => entry.startsWith(name + '='))), 'The image enables the vulnerable engine feature');
        }
      }
      if (group?.origin === 'pip-vendor') {
        const packages = (result.Packages || []).filter(p => p.Identifier?.PURL === finding.PkgIdentifier.PURL);
        assert.ok(packages.length && packages.every(p => p.AnalyzedBy === 'sbom'), 'A reviewed pip-vendor finding also matches installed runtime metadata');
      }
      if (group?.origin === 'runtime-overlay') {
        // Retain the vulnerable base-image finding. Accept only when the actual
        // image + locked read-only overlay probe proves the patched import path.
        assert.equal(runtime?.status, 'passed', 'Missing successful actual-image runtime probe');
        assert.equal(runtime.checks?.audioLock?.status, 'passed');
        assert.equal(runtime.checks.audioLock.details, policy.audioLockSha256);
        const replacement = group.replacement;
        assert.equal(replacement?.name, finding.PkgName);
        assert.equal(replacement.check, 'security.' + replacement.name);
        const proof = runtime.checks?.[replacement.check];
        assert.equal(proof?.status, 'passed');
        assert.equal(proof.details.version, replacement.version);
        assert.equal(proof.details.modulePath, replacement.modulePath);
        assert.ok(replacement.modulePath.startsWith('/opt/videoq-audio/') && !replacement.modulePath.includes('..'));
        if (replacement.name === 'dnspython') assert.equal(proof.details.oversizedWksRejected, true);
      }
      const risk = group ? undefined : findRiskAcceptance(policy, finding, now);
      if (risk) riskAccepted.push(finding);
      else (group ? accepted : blocking).push(finding);
    }
  }
  return {image: policy.image, reviewedAt: policy.reviewedAt, expiresAt: policy.expiresAt, scope: policy.scope, accepted, riskAccepted, blocking};
}

// An explicit owner decision to accept a reachable finding for a short period.
// It never claims not_affected, is limited to reviewed packages, and lapses on
// its own expiry, which may not exceed 14 days or the policy-wide expiry.
// vLLM reads VLLM_SERVER_DEV_MODE as the default of --enable-scale-out (v0.35.0
// vllm/entrypoints/common/cli_args.py). verifyWorkload rejects it on every container.
const forbiddenEngineEnv = Object.freeze(['VLLM_SERVER_DEV_MODE']);
const riskAcceptablePackages = Object.freeze(['orjson']);
function findRiskAcceptance(policy, finding, now) {
  const ids = [finding.VulnerabilityID, ...(finding.Aliases || [])];
  const entry = (policy.riskAcceptances || []).find(a => ids.includes(a.vulnerability)
    && a.package === finding.PkgName && a.version === finding.InstalledVersion && a.purl === finding.PkgIdentifier?.PURL);
  if (!entry) return undefined;
  assert.ok(riskAcceptablePackages.includes(entry.package), 'Risk acceptance is limited to reviewed packages');
  assert.equal(entry.status, 'affected_risk_accepted');
  assert.ok(entry.acceptedBy && entry.impactStatement && entry.references?.length, 'Risk acceptance needs an owner decision and rationale');
  assert.match(entry.tracking, /^https:\/\/github\.com\/videoq-jp\/videoq\/issues\/\d+$/, 'Risk acceptance needs a tracking issue');
  const reviewed = Date.parse(entry.reviewedAt), expires = Date.parse(entry.expiresAt);
  assert.ok(Number.isFinite(reviewed) && Number.isFinite(expires));
  assert.ok(expires - reviewed <= 14 * 86400000, 'Risk acceptance may not exceed 14 days');
  assert.ok(expires <= Date.parse(policy.expiresAt), 'Risk acceptance may not outlive the policy');
  assert.ok(now >= reviewed && now < expires, 'Risk acceptance expired or not yet valid');
  return entry;
}
module.exports = {assess, findRiskAcceptance, verifyWorkload, nativeMasks, verifyImageKernelReview, verifyImageMaskedFfmpegReview, verifyInternalHeaderProof};
