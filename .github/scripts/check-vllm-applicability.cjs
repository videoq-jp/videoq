// Evaluate exact findings only after verifying the image's actual files and workload.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const checksum = value => createHash('sha256').update(value).digest('hex');

const nativeMasks = Object.freeze(['PyNvVideoCodec', 'opencv_python_headless.libs', 'mooncake', 'torchcodec']
  .map(name => '/usr/local/lib/python3.12/dist-packages/' + name));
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

function verifyKernelReview(policy, files, additional = false, now = new Date()) {
  assert.ok([false, true, 'latest', 'restoration', 'release', 'followup', 'yearend'].includes(additional), 'Unknown kernel review');
  const yearend = additional === 'yearend';
  const followup = additional === 'followup';
  const release = additional === 'release';
  const latest = additional === 'latest';
  const restoration = additional === 'restoration';
  const reference = yearend ? policy.yearendKernelAffectedFileReview : followup ? policy.followupKernelAffectedFileReview : release ? policy.releaseKernelAffectedFileReview : restoration ? policy.restorationKernelAffectedFileReview : latest ? policy.latestKernelAffectedFileReview : additional ? policy.additionalKernelAffectedFileReview : policy.kernelAffectedFileReview;
  assert.equal(reference.file, yearend ? 'kernel-20261224-review.json' : followup ? 'kernel-20261209-review.json' : release ? 'kernel-20261205-review.json' : restoration ? 'kernel-20261203-review.json' : latest ? 'kernel-20261202-review.json' : additional ? 'kernel-20261127-additional-review.json' : 'kernel-20261126-review.json');
  const bytes = readFileSync(join(__dirname, '../../apps/inference/vllm/security', reference.file));
  assert.equal(checksum(bytes), reference.sha256);
  const evidence = JSON.parse(bytes);
  if (additional) verifyAdditionalReviewTime(evidence, policy, now);
  assert.equal(evidence.image, policy.image);
  assert.equal(evidence.inventorySha256, policy.kernelHeaderInventorySha256);
  assert.equal(evidence.rows.length, reference.count);
  assert.equal(reference.count, yearend ? 6 : followup ? 13 : release ? 42 : restoration ? 153 : latest ? 2 : additional ? 34 : 75);
  assert.equal(new Set(evidence.rows.map(row => row.cve)).size, reference.count);
  assert.deepEqual(files, [...evidence.inventoryFiles].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const paths = new Set(files.map(file => file.path));
  for (const row of evidence.rows) {
    assert.equal(checksum(row.primaryRecord), row.primarySha256);
    assert.equal(row.primaryUrl, `https://raw.githubusercontent.com/CVEProject/cvelistV5/${evidence.sourceCommit}/cves/2026/${row.cve.split('-')[2].slice(0, -3)}xxx/${row.cve}.json`);
    assert.match(evidence.sourceCommit, /^[a-f0-9]{40}$/);
    const record = JSON.parse(row.primaryRecord);
    assert.equal(record.cveMetadata.cveId, row.cve);
    assert.equal(record.cveMetadata.state, 'PUBLISHED');
    const affected = [...new Set(record.containers.cna.affected.flatMap(product => product.programFiles || []))].sort();
    assert.deepEqual(affected, row.affectedFiles);
    assert.ok(affected.length);
    assert.equal(row.classification, 'kernel_implementation_absent_from_user_space_header_package');
    assert.equal(row.package, 'linux-libc-dev');
    assert.equal(row.version, policy.osPackages['linux-libc-dev']);
    assert.equal(row.normalizedPurl, `pkg:deb/ubuntu/linux-libc-dev@${row.version}?arch=amd64&distro=ubuntu-24.04`);
    // Keep original scanner identity alongside the deliberately derived PURL.
    assert.equal(row.rawGrypePurl, row.normalizedPurl + '&upstream=linux');
    for (const path of affected) {
      assert.match(path, release
        ? /^(?:arch|block|drivers|fs|include|io_uring|kernel|lib|mm|net|sound|virt|Documentation|tools|security)\//
        : /^(?:arch|block|drivers|fs|include|io_uring|kernel|lib|mm|net|sound|virt|Documentation)\//);
      assert.ok(!path.includes('..') && !path.includes('/uapi/'));
      assert.ok(!paths.has('/usr/include/' + path));
      if (path.startsWith('include/') && paths.has('/usr/include/' + path.slice(8))) {
        assert.ok(restoration, 'Internal-header collision requires explicit content proof');
        verifyInternalHeaderProof(row, path, files);
      }
    }
  }
  return evidence.rows;
}

const internalHeaderSymbols = Object.freeze({
  'CVE-2026-139308': ['bpf_prog_dev_bound_moved', 'bpf_prog_dev_bound_inherit'],
  'CVE-2026-139304': ['bpf_func_context', 'bpf_func_info_aux', 'BPF_FUNC_CTX_CNT'],
  'CVE-2026-139296': ['struct bpf_map {', 'was_inner_map', 'sleepable_refcnt'],
  'CVE-2026-139204': ['KF_ITER_RET_INDEPENDENT', 'KF_PERFMON'],
});
function verifyInternalHeaderProof(row, path, files) {
  const proof = row.internalHeaderProof;
  assert.ok(Object.hasOwn(internalHeaderSymbols, row.cve));
  assert.equal(proof.headerPath, '/usr/include/' + path.slice(8));
  assert.equal(checksum(proof.headerBytes), proof.headerSha256);
  assert.equal(files.find(file => file.path === proof.headerPath)?.sha256, proof.headerSha256);
  assert.equal(checksum(proof.primaryPatch), proof.patchSha256);
  const record = JSON.parse(row.primaryRecord);
  const commit = proof.primaryPatch.match(/^From ([a-f0-9]{40}) /)?.[1];
  assert.ok(commit && record.containers.cna.references.some(ref => ref.url === 'https://git.kernel.org/stable/c/' + commit));
  assert.equal(proof.patchUrl, 'https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/patch/?id=' + commit);
  assert.ok(proof.primaryPatch.includes('diff --git a/' + path + ' b/' + path));
  assert.deepEqual(proof.internalAffectedSymbolsAbsent, internalHeaderSymbols[row.cve]);
  for (const symbol of internalHeaderSymbols[row.cve]) {
    assert.ok(proof.primaryPatch.includes(symbol));
    assert.ok(!proof.headerBytes.includes(symbol));
  }
}

const maskedFfmpegCves = Object.freeze(['135736', '135742', '135743', '135739', '135722', '135725', '135734', '135740', '135737', '135738', '135723'].map(id => 'CVE-2026-' + id));
const additionalMaskedFfmpegCves = Object.freeze(['CVE-2026-135706', 'CVE-2026-135709']);
const latestMaskedFfmpegCves = Object.freeze(['CVE-2026-137907']);
const yearendMaskedFfmpegCves = Object.freeze(['CVE-2026-154752', 'CVE-2026-154754', 'CVE-2026-154760']);
function verifyMaskedFfmpegReview(policy, report, native, runtime, review = 'original', now = new Date()) {
  assert.ok(['original', 'additional', 'latest', 'yearend'].includes(review));
  const yearend = review === 'yearend', latest = review === 'latest', additional = review !== 'original';
  const reference = yearend ? policy.yearendMaskedFfmpegReview : latest ? policy.latestMaskedFfmpegReview : additional ? policy.additionalMaskedFfmpegReview : policy.maskedFfmpegReview;
  const reviewedCves = yearend ? yearendMaskedFfmpegCves : latest ? latestMaskedFfmpegCves : additional ? additionalMaskedFfmpegCves : maskedFfmpegCves;
  assert.equal(reference?.file, yearend ? 'masked-ffmpeg-20261224-review.json' : latest ? 'masked-ffmpeg-20261128-review.json' : additional ? 'masked-ffmpeg-20261127-additional-review.json' : 'masked-ffmpeg-20261126-review.json');
  assert.equal(reference.count, reviewedCves.length);
  const bytes = readFileSync(join(__dirname, '../../apps/inference/vllm/security', reference.file));
  assert.equal(checksum(bytes), reference.sha256);
  const evidence = JSON.parse(bytes);
  if (additional) verifyAdditionalReviewTime(evidence, policy, now);
  assert.equal(evidence.image, policy.image);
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
  // Pin the complete actual check set, including source/member hashes,
  // normalized auto waveforms, flushed references, all staged mappings and
  // namespace/absolute-load denials. A copied JSON file is not authentication:
  // the caller must obtain it from the trusted native workflow artifact.
  assert.deepEqual(runtime.checks, evidence.requiredRuntimeChecks);
  assert.equal(evidence.rows.length, reviewedCves.length);
  assert.equal(new Set(evidence.rows.map(row => row.cve)).size, reviewedCves.length);
  const group = policy.groups.find(group => group.exactFindingReview?.includes(reviewedCves[0]));
  assert.deepEqual(group.exactFindingReview, reviewedCves);
  assert.deepEqual(evidence.rows.map(row => row.cve), reviewedCves);
  const denial = runtime.checks['security.maskedNativeDenial'].details;
  const boundary = runtime.checks['security.servingAudioBoundary'].details;
  assert.deepEqual(runtime.checks['security.maskedNative'].details, nativeMasks);
  assert.equal(boundary.nativeFilterTraceComplete, false);
  assert.deepEqual(boundary.loadedFfmpegLibraries, denial.loadedFfmpeg);
  assert.equal(denial.loadedFfmpeg.length, 7);
  assert.ok(Object.values(boundary.diagnosticImportMaps).every(paths =>
    JSON.stringify(paths) === JSON.stringify(denial.loadedFfmpeg)));
  for (const path of denial.loadedFfmpeg) {
    assert.ok(path.startsWith('/opt/videoq-audio/'));
    assert.match(boundary.pyavWheelMembers[path.slice('/opt/videoq-audio/'.length)], /^[a-f0-9]{64}$/);
  }
  for (const row of evidence.rows) {
    assert.equal(row.package, 'ffmpeg');
    assert.equal(row.version, '8.1.1');
    assert.equal(row.purl, 'pkg:generic/ffmpeg@8.1.1');
    assert.equal(checksum(row.primaryRecord), row.primarySha256);
    const record = JSON.parse(row.primaryRecord);
    assert.equal(record.cveMetadata.cveId, row.cve);
    assert.equal(record.cveMetadata.state, 'PUBLISHED');
    const source = yearend ? 'a0af21702becc80daae4ec59602fc2d2ceee2e98' : latest ? 'f95ca95c64cd380387c0707726cff2971bbc7c3f' : additional ? 'b0cd7b5412b9aa02e40e3ab97d536b87dc57f8bc' : '7e4de3c1bcb5d5a1818ac5b96c2cf5370cad98b8';
    assert.equal(row.primaryUrl, `https://raw.githubusercontent.com/CVEProject/cvelistV5/${source}/cves/2026/${yearend ? '154xxx' : latest ? '137xxx' : '135xxx'}/${row.cve}.json`);
    assert.equal(row.locations.length, 26);
    assert.deepEqual([...row.locations].sort(), [...denial.absoluteLoadsDenied].sort());
    assert.ok(row.locations.every(path => nativeMasks.slice(0, 2).some(mask => path.startsWith(mask + '/'))));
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
  const kernelRows = policy.kernelAffectedFileReview ? verifyKernelReview(policy, files) : [];
  if (policy.additionalKernelAffectedFileReview) {
    assert.ok(policy.kernelAffectedFileReview, 'Additional review cannot replace the original kernel review');
    kernelRows.push(...verifyKernelReview(policy, files, true, now));
    assert.equal(new Set(kernelRows.map(row => row.cve)).size, kernelRows.length, 'Kernel reviews cannot overlap');
  }
  assert.equal(actual.pipVendor.sha256, policy.pipVendorBomSha256);
  for (const [name, version] of Object.entries(policy.runtimePython)) {
    assert.equal(actual.python[name].version, version);
    assert.ok(actual.python[name].modulePath.startsWith('/usr/local/lib/python3.12/dist-packages/'));
    assert.ok(!actual.python[name].modulePath.includes('/pip/_vendor/'));
  }
  assert.equal(profiles.length, 10, 'Review all five NVIDIA profiles before and after offline provisioning');
  profiles.forEach(documents => verifyWorkload(documents, policy));
  const accepted = [], riskAccepted = [], blocking = [];
  let maskedFfmpegRows, additionalMaskedFfmpegRows, latestMaskedFfmpegRows, yearendMaskedFfmpegRows, latestKernelRows, restorationKernelRows, releaseKernelRows, followupKernelRows, yearendKernelRows;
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
        assert.ok(['kernel-headers', 'unused-tools', 'openssl-unused-protocol', 'pip-vendor', 'runtime-overlay', 'masked-native', 'kernel-headers-exact-files', 'disabled-engine-feature'].includes(group.origin));
      }
      if (group?.origin === 'kernel-headers-exact-files') {
        let row = kernelRows.find(row => row.cve === finding.VulnerabilityID);
        if (!row && policy.latestKernelAffectedFileReview) {
          latestKernelRows ||= verifyKernelReview(policy, files, 'latest', now);
          assert.equal(new Set([...kernelRows, ...latestKernelRows].map(row => row.cve)).size,
            kernelRows.length + latestKernelRows.length, 'Kernel reviews cannot overlap');
          row = latestKernelRows.find(row => row.cve === finding.VulnerabilityID);
        }
        if (!row && policy.restorationKernelAffectedFileReview) {
          restorationKernelRows ||= verifyKernelReview(policy, files, 'restoration', now);
          assert.equal(new Set([...kernelRows, ...(latestKernelRows || []), ...restorationKernelRows].map(row => row.cve)).size, kernelRows.length + (latestKernelRows || []).length + restorationKernelRows.length, 'Kernel reviews cannot overlap');
          row = restorationKernelRows.find(row => row.cve === finding.VulnerabilityID);
        }
        if (!row && policy.releaseKernelAffectedFileReview) {
          releaseKernelRows ||= verifyKernelReview(policy, files, 'release', now);
          const previous = [...kernelRows, ...(latestKernelRows || []), ...(restorationKernelRows || [])];
          assert.equal(new Set([...previous, ...releaseKernelRows].map(row => row.cve)).size,
            previous.length + releaseKernelRows.length, 'Kernel reviews cannot overlap');
          row = releaseKernelRows.find(row => row.cve === finding.VulnerabilityID);
        }
        if (!row && policy.followupKernelAffectedFileReview) {
          followupKernelRows ||= verifyKernelReview(policy, files, 'followup', now);
          // Compare against every earlier review, even ones no finding has loaded yet.
          latestKernelRows ||= policy.latestKernelAffectedFileReview ? verifyKernelReview(policy, files, 'latest', now) : undefined;
          restorationKernelRows ||= policy.restorationKernelAffectedFileReview ? verifyKernelReview(policy, files, 'restoration', now) : undefined;
          releaseKernelRows ||= policy.releaseKernelAffectedFileReview ? verifyKernelReview(policy, files, 'release', now) : undefined;
          const previous = [...kernelRows, ...(latestKernelRows || []), ...(restorationKernelRows || []), ...(releaseKernelRows || [])];
          assert.equal(new Set([...previous, ...followupKernelRows].map(row => row.cve)).size,
            previous.length + followupKernelRows.length, 'Kernel reviews cannot overlap');
          row = followupKernelRows.find(row => row.cve === finding.VulnerabilityID);
        }
        if (!row && policy.yearendKernelAffectedFileReview) {
          yearendKernelRows ||= verifyKernelReview(policy, files, 'yearend', now);
          latestKernelRows ||= policy.latestKernelAffectedFileReview ? verifyKernelReview(policy, files, 'latest', now) : undefined;
          restorationKernelRows ||= policy.restorationKernelAffectedFileReview ? verifyKernelReview(policy, files, 'restoration', now) : undefined;
          releaseKernelRows ||= policy.releaseKernelAffectedFileReview ? verifyKernelReview(policy, files, 'release', now) : undefined;
          followupKernelRows ||= policy.followupKernelAffectedFileReview ? verifyKernelReview(policy, files, 'followup', now) : undefined;
          const previous = [...kernelRows, ...(latestKernelRows || []), ...(restorationKernelRows || []), ...(releaseKernelRows || []), ...(followupKernelRows || [])];
          assert.equal(new Set([...previous, ...yearendKernelRows].map(row => row.cve)).size,
            previous.length + yearendKernelRows.length, 'Kernel reviews cannot overlap');
          row = yearendKernelRows.find(row => row.cve === finding.VulnerabilityID);
        }
        assert.ok(row, 'Exact primary CVE evidence required; aliases cannot extend this review');
        assert.equal(finding.PkgName, row.package);
        assert.equal(finding.InstalledVersion, row.version);
        assert.equal(finding.PkgIdentifier.PURL, row.normalizedPurl);
        assert.deepEqual([...finding.Locations].sort(), row.locations);
      }
      const yearendMasked = yearendMaskedFfmpegCves.some(id => [finding.VulnerabilityID, ...(finding.Aliases || [])].includes(id));
      const latestMasked = latestMaskedFfmpegCves.some(id => [finding.VulnerabilityID, ...(finding.Aliases || [])].includes(id));
      const additionalMasked = additionalMaskedFfmpegCves.some(id => [finding.VulnerabilityID, ...(finding.Aliases || [])].includes(id));
      if (group && (yearendMasked || latestMasked || additionalMasked || maskedFfmpegCves.some(id => [finding.VulnerabilityID, ...(finding.Aliases || [])].includes(id)))) {
        const rows = yearendMasked
          ? yearendMaskedFfmpegRows ||= verifyMaskedFfmpegReview(policy, report, native, runtime, 'yearend', now)
          : latestMasked
          ? latestMaskedFfmpegRows ||= verifyMaskedFfmpegReview(policy, report, native, runtime, 'latest', now)
          : additionalMasked
          ? additionalMaskedFfmpegRows ||= verifyMaskedFfmpegReview(policy, report, native, runtime, 'additional', now)
          : maskedFfmpegRows ||= verifyMaskedFfmpegReview(policy, report, native, runtime);
        const row = rows.find(row => row.cve === finding.VulnerabilityID);
        assert.ok(row, 'Exact reviewed CVE required; aliases cannot extend masked-library review');
        assert.equal(finding.PkgName, row.package);
        assert.equal(finding.InstalledVersion, row.version);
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
        const proof = runtime.checks?.[replacement.check];
        assert.equal(proof?.status, 'passed');
        assert.equal(proof.details.version, replacement.version);
        assert.equal(proof.details.modulePath, replacement.modulePath);
        assert.ok(replacement.modulePath.startsWith('/opt/videoq-audio/') && !replacement.modulePath.includes('..'));
        assert.equal(proof.details.oversizedWksRejected, true);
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
const riskAcceptablePackages = Object.freeze(['orjson']);
function findRiskAcceptance(policy, finding, now) {
  const entry = (policy.riskAcceptances || []).find(a => a.vulnerability === finding.VulnerabilityID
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
module.exports = {assess, findRiskAcceptance, verifyWorkload, verifyKernelReview, nativeMasks, verifyMaskedFfmpegReview, verifyInternalHeaderProof};
