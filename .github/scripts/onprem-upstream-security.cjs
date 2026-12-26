// Preserve raw findings; apply the runtime assessment only after checking its scope.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');

function verifyRuntime(documents, policy) {
  const deployments = documents.filter(d => d?.kind === 'Deployment');
  const servers = [];
  for (const deployment of deployments) {
    const pod = deployment.spec.template.spec;
    for (const init of pod.initContainers || []) {
      assert.notEqual(init.image, policy.image, 'Assessed image cannot run initialization commands');
    }
    for (const container of pod.containers || []) {
      if (container.image !== policy.image) continue;
      servers.push(container.name);
      assert.ok((policy.engine === 'whispercpp' ? ['engine'] : ['chat', 'embedding']).includes(container.name));
      assert.equal(pod.automountServiceAccountToken, false);
      assert.equal(pod.hostNetwork, undefined);
      assert.equal(pod.securityContext.runAsNonRoot, true);
      assert.equal(pod.securityContext.runAsUser, 10001);
      if (policy.engine === 'whispercpp') assert.deepEqual(container.command, ['/app/build/bin/whisper-server']);
      else assert.equal(container.command, undefined, 'Use the reviewed native image entrypoint');
      assert.equal(container.lifecycle, undefined, 'No additional startup commands');
      assert.equal(container.envFrom, undefined);
      assert.equal(container.securityContext.runAsUser, undefined);
      assert.equal(container.securityContext.privileged, undefined);
      assert.equal(container.securityContext.allowPrivilegeEscalation, false);
      assert.equal(container.securityContext.readOnlyRootFilesystem, true);
      assert.deepEqual(container.securityContext.capabilities, { drop: ['ALL'] });
      if (policy.engine === 'llamacpp') assert.ok(container.args.includes('--offline'));
      else {
        const tmp = container.args.indexOf('--tmp-dir');
        assert.ok(tmp >= 0);
        assert.equal(container.args[tmp + 1], '/tmp');
      }
      assert.equal(container.args[0], '--model');
      assert.match(container.args[1], /^\/models\/[a-f0-9]{40}\/[^/]+\.(gguf|bin)$/);
      assert.ok(!container.args.some(a => /^(--hf-|--model-url|--rpc)/.test(a)));
      assert.equal(container.env.find(e => e.name === 'HF_HUB_OFFLINE')?.value, '1');
      assert.ok(!container.env.some(e => /^(LD_|BASH_ENV|ENV$)/.test(e.name)));
      assert.deepEqual(container.volumeMounts, [
        { name: 'models', mountPath: '/models', readOnly: true },
        { name: 'tmp', mountPath: '/tmp' },
      ]);
      assert.deepEqual(pod.volumes.find(v => v.name === 'tmp'), { name: 'tmp', emptyDir: { sizeLimit: '256Mi' } });
    }
  }
  if (policy.engine === 'whispercpp') assert.deepEqual(servers, ['engine']);
  else assert.ok(servers.includes('chat') && servers.includes('embedding'), 'Both reviewed llama.cpp servers must be rendered');
}

function assess(report, policy, architecture, profiles, now = new Date(), headerEvidence) {
  assert.ok(['llamacpp', 'whispercpp'].includes(policy.engine));
  policy = { ...policy, image: policy.images?.[architecture] || policy.image };
  assert.ok(policy.owner && policy.impactStatement && policy.references?.length);
  const reviewed = Date.parse(policy.reviewedAt), expires = Date.parse(policy.expiresAt);
  assert.ok(Number.isFinite(reviewed) && Number.isFinite(expires));
  assert.ok(now >= reviewed && now < expires, 'Runtime assessment expired or not yet valid');
  assert.ok(expires > reviewed && expires - reviewed <= 30 * 86400000, 'Review interval must not exceed 30 days');
  assert.equal(policy.status, 'not_affected');
  assert.equal(policy.justification, 'vulnerable_code_not_in_execute_path');
  assert.ok(policy.architectures.includes(architecture));
  assert.equal(report.SchemaVersion, 2);
  assert.equal(report.ArtifactType, 'container_image');
  assert.ok(report.Metadata.RepoDigests.includes(policy.image), 'Unreviewed image digest');
  assert.deepEqual(report.Metadata.OS, policy.os);
  const config = report.Metadata.ImageConfig;
  assert.equal(config.architecture, architecture);
  assert.equal(config.os, 'linux');
  assert.deepEqual(config.config.Entrypoint, policy.imageEntrypoint);
  assert.ok(!config.config.Cmd?.length && !config.config.OnBuild?.length);
  if (policy.engine === 'llamacpp') assert.equal(config.config.Labels['org.opencontainers.image.revision'], policy.sourceRevision);
  assert.equal(profiles.length, 3, 'Check default, downloaded and pre-provisioned CPU deployments');
  profiles.forEach(documents => verifyRuntime(documents, policy));
  assert.ok(report.Results?.some(r => r.Type === 'ubuntu' && r.Class === 'os-pkgs'), 'Missing OS scan');
  const accepted = [], preAssessed = [], blocking = [];
  if (policy.engine === 'whispercpp') {
    assert.ok(headerEvidence, 'The existing header assessment requires verified image inventory');
    assert.deepEqual(headerEvidence.actual, headerEvidence.approved);
    assert.equal(headerEvidence.actual.image, policy.image);
    assert.equal(headerEvidence.actual.architecture, architecture);
  }
  for (const result of report.Results) {
    assert.ok(!result.ModifiedFindings?.length, 'Use a raw scan without suppressions');
    for (const modified of result.ExperimentalModifiedFindings || []) {
      assert.equal(policy.engine, 'whispercpp', 'Unexpected suppressed findings');
      const f = modified.Finding;
      assert.equal(modified.Type, 'vulnerability');
      assert.equal(modified.Status, 'not_affected');
      assert.equal(modified.Statement, 'vulnerable_code_not_present');
      assert.equal(modified.Source, 'apps/inference/whispercpp/security/kernel-headers.openvex.json');
      assert.equal(f.PkgName, 'linux-libc-dev');
      assert.equal(f.InstalledVersion, headerEvidence.actual.version);
      const purl = `pkg:deb/ubuntu/linux-libc-dev@${f.InstalledVersion}?arch=${architecture}&distro=ubuntu-22.04`;
      assert.equal(f.PkgIdentifier?.PURL, purl);
      assert.ok(headerEvidence.vex.statements.some(s => s.vulnerability.name === f.VulnerabilityID
        && s.status === modified.Status && s.justification === modified.Statement
        && s.products.some(p => p['@id'] === purl)), 'Unreviewed header CVE suppression');
      preAssessed.push(modified);
    }
    for (const finding of result.Vulnerabilities || []) {
      if (!['HIGH', 'CRITICAL', 'UNKNOWN'].includes(finding.Severity)) continue;
      const purl = `pkg:deb/ubuntu/${finding.PkgName}@${finding.InstalledVersion}?arch=${architecture}&distro=ubuntu-${policy.os.Name}`;
      const inScope = result.Type === 'ubuntu' && result.Class === 'os-pkgs'
        && finding.VulnerabilityID === policy.vulnerability
        && policy.packages[finding.PkgName] === finding.InstalledVersion
        && finding.PkgIdentifier?.PURL === purl;
      (inScope ? accepted : blocking).push(finding);
    }
  }
  return { image: policy.image, architecture, vulnerability: policy.vulnerability, assessedAt: now.toISOString(), expiresAt: policy.expiresAt,
    owner: policy.owner, status: policy.status, justification: policy.justification,
    impactStatement: policy.impactStatement, accepted, preAssessed, blocking };
}

function assessMinimalWhisper(report, policy, architecture, profiles, runtime) {
  assert.equal(policy.engine, 'whispercpp');
  assert.equal(policy.mode, 'strict-no-exceptions');
  const image = policy.images[architecture];
  assert.ok(image?.startsWith('ghcr.io/videoq-jp/videoq-whispercpp-candidate@sha256:'));
  assert.equal(report.SchemaVersion, 2);
  assert.equal(report.ArtifactType, 'container_image');
  assert.ok(report.Metadata.RepoDigests.includes(image), 'Unreviewed minimal runtime digest');
  assert.deepEqual(report.Metadata.OS, policy.os);
  const config = report.Metadata.ImageConfig;
  assert.equal(config.architecture, architecture); assert.equal(config.os, 'linux');
  assert.deepEqual(config.config.Entrypoint, policy.imageEntrypoint);
  assert.deepEqual(config.config.Cmd, ['--help']);
  assert.equal(config.config.User, '10001:10001');
  assert.ok(!config.config.OnBuild?.length);
  assert.equal(config.config.Labels['org.opencontainers.image.revision'], policy.sourceRevision);
  assert.equal(config.config.Labels['io.videoq.whisper.upstream.image'], policy.upstreamImages[architecture]);
  assert.equal(profiles.length, 3);
  profiles.forEach(documents => verifyRuntime(documents, { ...policy, image }));
  assert.equal(runtime.architecture, architecture);
  assert.equal(runtime.candidateConfigDigest, policy.configDigests[architecture]);
  assert.equal(runtime.upstreamImage, policy.upstreamImages[architecture]);
  assert.equal(runtime.nonRootReadOnlyNoEgressServerHealth, true);
  assert.equal(runtime.syntheticWavInference, true);
  assert.ok(report.Results?.some(r => r.Type === 'wolfi' && r.Class === 'os-pkgs'), 'Missing final OS package inventory');
  const blocking = [];
  for (const result of report.Results) {
    assert.ok(!result.ModifiedFindings?.length && !result.ExperimentalModifiedFindings?.length, 'Minimal runtime accepts no suppressed findings');
    for (const finding of result.Vulnerabilities || []) {
      if (['HIGH', 'CRITICAL', 'UNKNOWN'].includes(finding.Severity)) blocking.push(finding);
    }
  }
  return { image, architecture, mode: policy.mode, accepted: [], preAssessed: [], blocking,
    nativeRuntimeChecked: true, sourceRevision: policy.sourceRevision };
}

function assessStrictLlamacpp(report, policy, architecture, profiles, runtime, models) {
  assert.equal(policy.engine, 'llamacpp');
  assert.equal(policy.mode, 'strict-no-exceptions');
  assert.ok(policy.platformImages[architecture]);
  assert.equal(report.SchemaVersion, 2);
  assert.equal(report.ArtifactType, 'container_image');
  assert.ok(report.Metadata.RepoDigests.includes(policy.image), 'Unreviewed llama.cpp digest');
  assert.deepEqual(report.Metadata.OS, policy.os);
  const config = report.Metadata.ImageConfig;
  assert.equal(config.architecture, architecture); assert.equal(config.os, 'linux');
  assert.deepEqual(config.config.Entrypoint, policy.imageEntrypoint);
  assert.ok(!config.config.Cmd?.length && !config.config.OnBuild?.length);
  assert.equal(config.config.Labels['org.opencontainers.image.revision'], policy.sourceRevision);
  assert.equal(profiles.length, 3);
  profiles.forEach(documents => verifyRuntime(documents, policy));
  assert.equal(runtime.verifierSha256, createHash('sha256').update(readFileSync(resolve(__dirname, '../../apps/inference/llamacpp/verify_runtime.py'))).digest('hex'), 'Native verifier source differs');
  assert.equal(runtime.schemaVersion, 1); assert.equal(runtime.engine, policy.engine);
  assert.equal(runtime.image, policy.image); assert.equal(runtime.architecture, architecture);
  assert.equal(runtime.nativeArchitecture, architecture, 'CPU proof must run natively');
  assert.equal(runtime.platformImage, policy.platformImages[architecture]);
  assert.equal(runtime.sourceRevision, policy.sourceRevision);
  assert.deepEqual(Object.keys(runtime.servers).sort(), ['chat', 'embedding']);
  for (const documents of profiles) {
    for (const deployment of documents.filter(d => d?.kind === 'Deployment')) {
      for (const container of deployment.spec.template.spec.containers || []) {
        if (container.image !== policy.image) continue;
        const server = runtime.servers[container.name];
        assert.deepEqual(server.args, container.args, 'Native proof must exercise the rendered startup arguments');
        const model = models[container.name];
        assert.deepEqual(server.model, { repo: model.modelRepo, revision: model.modelRevision,
          file: model.modelFile, sha256: model.modelSha256 });
        assert.deepEqual(server.confinement, { user: '10001:10001', networkMode: 'none', readOnlyRootfs: true, capDrop: ['ALL'] });
        assert.deepEqual(server.health, { status: 'ok' });
      }
    }
  }
  const chat = runtime.servers.chat.chat, embedding = runtime.servers.embedding.embedding;
  assert.ok(chat.answer?.includes('確認完了') && chat.streamedAnswer?.includes('確認完了') && chat.streamDone === true);
  assert.equal(embedding.count, 2); assert.deepEqual(embedding.dimensions, [1536, 1536]);
  assert.equal(embedding.finiteNonzero, true); assert.equal(embedding.vectorsDiffer, true);
  const os = report.Results.filter(r => r.Class === 'os-pkgs' && r.Type === 'ubuntu');
  assert.ok(os.length, 'Missing native OS inventory');
  for (const [name, version] of Object.entries(policy.requiredOsPackages)) {
    const purl = `pkg:deb/ubuntu/${name}@${version}?arch=${architecture}&distro=ubuntu-${policy.os.Name}`;
    assert.ok(os.some(result => result.Packages?.some(p => p.Name === name && p.Version === version && p.Identifier?.PURL === purl)),
      `Missing fixed OS package: ${name}`);
  }
  const blocking = [];
  for (const result of report.Results) {
    assert.ok(!result.ModifiedFindings?.length && !result.ExperimentalModifiedFindings?.length, 'Strict CPU runtime accepts no suppressed findings');
    for (const finding of result.Vulnerabilities || []) {
      if (['HIGH', 'CRITICAL', 'UNKNOWN'].includes(finding.Severity)) blocking.push(finding);
    }
  }
  return { image: policy.image, architecture, mode: policy.mode, accepted: [], preAssessed: [], blocking,
    nativeRuntimeChecked: true, sourceRevision: policy.sourceRevision };
}

// Patched runtime: the exact reviewed upstream platform image plus dated Ubuntu
// security updates (apps/inference/llamacpp/Dockerfile). Every identity, runtime and
// no-exception check of the upstream path still applies; the candidate is bound to
// the verified local build through its OCI config digest instead of a registry digest.
function ociConfigDigest(ociDir, architecture) {
  const blob = digest => readFileSync(resolve(ociDir, 'blobs', ...digest.split(':')));
  const index = JSON.parse(readFileSync(resolve(ociDir, 'index.json')));
  assert.equal(index.manifests?.length, 1, 'Exactly one candidate manifest required');
  let manifestDigest = index.manifests[0].digest;
  let manifest = JSON.parse(blob(manifestDigest));
  if (manifest.manifests) {
    const selected = manifest.manifests.filter(m => m.platform?.architecture === architecture && m.platform?.os === 'linux');
    assert.equal(selected.length, 1, 'Exactly one native candidate manifest required');
    manifestDigest = selected[0].digest;
    manifest = JSON.parse(blob(manifestDigest));
  }
  const config = blob(manifest.config.digest);
  assert.equal(`sha256:${createHash('sha256').update(config).digest('hex')}`, manifest.config.digest);
  // Docker reports the config digest (classic store) or the manifest digest
  // (containerd store) as the image ID; both identify only this exact artifact.
  return [manifest.config.digest, manifestDigest];
}

function assessPatchedLlamacpp(report, policy, patched, architecture, profiles, runtime, models, candidateDigests) {
  assert.ok(Array.isArray(candidateDigests) && candidateDigests.length === 2);
  assert.equal(policy.engine, 'llamacpp');
  assert.equal(policy.mode, 'strict-no-exceptions');
  assert.equal(patched.engine, 'llamacpp');
  assert.equal(patched.mode, 'strict-no-exceptions');
  assert.match(patched.ubuntuSnapshot, /^\d{8}T\d{6}Z$/);
  assert.deepEqual(patched.removedPaths, ['/usr/bin/pebble', '/var/lib/pebble']);
  assert.ok(Object.keys(patched.requiredOsPackages || {}).length, 'Patched runtime must name its fixed OS packages');
  assert.ok(policy.platformImages[architecture]);
  assert.equal(report.SchemaVersion, 2);
  assert.equal(report.ArtifactType, 'container_image');
  assert.deepEqual(report.Metadata.OS, policy.os);
  const config = report.Metadata.ImageConfig;
  assert.equal(config.architecture, architecture); assert.equal(config.os, 'linux');
  assert.deepEqual(config.config.Entrypoint, policy.imageEntrypoint);
  assert.ok(!config.config.Cmd?.length && !config.config.OnBuild?.length);
  assert.equal(config.config.Labels['org.opencontainers.image.revision'], policy.sourceRevision);
  assert.equal(profiles.length, 3);
  profiles.forEach(documents => verifyRuntime(documents, policy));
  assert.equal(runtime.verifierSha256, createHash('sha256').update(readFileSync(resolve(__dirname, '../../apps/inference/llamacpp/verify_runtime.py'))).digest('hex'), 'Native verifier source differs');
  assert.equal(runtime.schemaVersion, 1); assert.equal(runtime.engine, policy.engine);
  assert.equal(runtime.image, policy.image); assert.equal(runtime.architecture, architecture);
  assert.equal(runtime.nativeArchitecture, architecture, 'CPU proof must run natively');
  assert.equal(runtime.platformImage, policy.platformImages[architecture]);
  assert.equal(runtime.sourceRevision, policy.sourceRevision);
  assert.deepEqual(runtime.candidate, { upstream: policy.platformImages[architecture], ubuntuSnapshot: patched.ubuntuSnapshot,
    imageId: runtime.candidate?.imageId, removedPaths: patched.removedPaths, osPackages: patched.requiredOsPackages },
    'Native proof must exercise the scanned patched candidate built from the pinned upstream image');
  assert.ok(candidateDigests.includes(runtime.candidate.imageId), 'Native proof ran a different image than the scanned candidate');
  assert.deepEqual(Object.keys(runtime.servers).sort(), ['chat', 'embedding']);
  for (const documents of profiles) {
    for (const deployment of documents.filter(d => d?.kind === 'Deployment')) {
      for (const container of deployment.spec.template.spec.containers || []) {
        if (container.image !== policy.image) continue;
        const server = runtime.servers[container.name];
        assert.deepEqual(server.args, container.args, 'Native proof must exercise the rendered startup arguments');
        const model = models[container.name];
        assert.deepEqual(server.model, { repo: model.modelRepo, revision: model.modelRevision,
          file: model.modelFile, sha256: model.modelSha256 });
        assert.deepEqual(server.confinement, { user: '10001:10001', networkMode: 'none', readOnlyRootfs: true, capDrop: ['ALL'] });
        assert.deepEqual(server.health, { status: 'ok' });
        assert.equal(server.imageId, runtime.candidate.imageId, 'Native server ran a different image');
      }
    }
  }
  const chat = runtime.servers.chat.chat, embedding = runtime.servers.embedding.embedding;
  assert.ok(chat.answer?.includes('確認完了') && chat.streamedAnswer?.includes('確認完了') && chat.streamDone === true);
  assert.equal(embedding.count, 2); assert.deepEqual(embedding.dimensions, [1536, 1536]);
  assert.equal(embedding.finiteNonzero, true); assert.equal(embedding.vectorsDiffer, true);
  const os = report.Results.filter(r => r.Class === 'os-pkgs' && r.Type === 'ubuntu');
  assert.ok(os.length, 'Missing native OS inventory');
  // Every fixed package the upstream pin requires must also be pinned, at the
  // snapshot's exact version, for the patched candidate.
  for (const name of Object.keys(policy.requiredOsPackages)) {
    assert.ok(Object.hasOwn(patched.requiredOsPackages, name), `Patched runtime must pin the upstream-required package: ${name}`);
  }
  for (const [name, version] of Object.entries(patched.requiredOsPackages)) {
    // PURL versions percent-encode the epoch colon; architecture-independent packages are arch=all.
    const purls = [architecture, 'all'].map(arch =>
      `pkg:deb/ubuntu/${name}@${encodeURIComponent(version)}?arch=${arch}&distro=ubuntu-${policy.os.Name}`);
    assert.ok(os.some(result => result.Packages?.some(p => p.Name === name && p.Version === version && purls.includes(p.Identifier?.PURL))),
      `Missing fixed OS package: ${name}`);
  }
  for (const result of report.Results) {
    for (const pkg of result.Packages || []) {
      assert.ok(!(pkg.Locations || []).some(location => patched.removedPaths.some(path => location === path || location.startsWith(path + '/'))),
        `Removed path still present in the scanned candidate: ${pkg.Name}`);
    }
  }
  const blocking = [];
  for (const result of report.Results) {
    assert.ok(!result.ModifiedFindings?.length && !result.ExperimentalModifiedFindings?.length, 'Strict CPU runtime accepts no suppressed findings');
    for (const finding of result.Vulnerabilities || []) {
      if (['HIGH', 'CRITICAL', 'UNKNOWN'].includes(finding.Severity)) blocking.push(finding);
    }
  }
  return { image: runtime.candidate.imageId, upstream: policy.platformImages[architecture], architecture, mode: policy.mode,
    accepted: [], preAssessed: [], blocking, nativeRuntimeChecked: true, sourceRevision: policy.sourceRevision,
    ubuntuSnapshot: patched.ubuntuSnapshot };
}

function main() {
  const { parseAllDocuments, parse } = require('yaml');
  const [input, architecture, output, engine = 'llamacpp'] = process.argv.slice(2);
  assert.ok(input && architecture && output, 'Usage: onprem-upstream-security.cjs RAW_REPORT ARCH OUTPUT');
  const root = resolve(__dirname, '../..');
  assert.ok(['llamacpp', 'llamacpp-patched', 'whispercpp'].includes(engine));
  const policy = JSON.parse(readFileSync(resolve(root, engine === 'whispercpp'
    ? '.github/whisper-runtime-pins.json' : 'apps/inference/llamacpp/security/runtime-pins.json')));
  const values = parse(readFileSync(resolve(root, 'charts/videoq-inference/values.yaml'), 'utf8'));
  const image = engine !== 'whispercpp' ? values.llamacpp.image : values.whispercpp.images[architecture];
  assert.equal(`${image.repository}@${image.digest}`, policy.images?.[architecture] || policy.image);
  for (const server of Object.values(values.servers)) assert.deepEqual(server.extraArgs, [], 'Review additional runtime arguments');
  const profiles = [[], ['-f', 'charts/videoq-inference/examples/llamacpp-cpu.yaml'],
    ['-f', 'charts/videoq-inference/examples/llamacpp-cpu.yaml', '--set', 'downloadModels=false', '--set', 'networkPolicy.denyEgress=true']]
    .map(args => [...args, '--set', `whispercpp.architecture=${architecture}`])
    .map(args => parseAllDocuments(execFileSync(process.env.HELM_BIN || 'helm',
      ['template', 'assessment', 'charts/videoq-inference', ...args], { cwd: root, encoding: 'utf8' }))
      .map(d => { assert.equal(d.errors.length, 0); return d.toJSON(); }));
  const report = JSON.parse(readFileSync(input));
  const llamacppReceipt = () => JSON.parse(readFileSync(process.env.LLAMACPP_RUNTIME_RECEIPT || resolve(root, 'llamacpp-runtime.json')));
  const result = engine === 'whispercpp'
    ? assessMinimalWhisper(report, policy, architecture, profiles, JSON.parse(readFileSync(process.env.MINIMAL_RUNTIME_RECEIPT || resolve(root, 'minimal-runtime.json'))))
    : engine === 'llamacpp-patched'
    ? assessPatchedLlamacpp(report, policy, JSON.parse(readFileSync(resolve(root, 'apps/inference/llamacpp/security/patched-runtime.json'))),
      architecture, profiles, llamacppReceipt(), values.servers, ociConfigDigest(process.env.PATCHED_OCI_DIR || assert.fail('PATCHED_OCI_DIR is required'), architecture))
    : assessStrictLlamacpp(report, policy, architecture, profiles, JSON.parse(readFileSync(process.env.LLAMACPP_RUNTIME_RECEIPT || resolve(root, 'llamacpp-runtime.json'))), values.servers);
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  console.log(result.mode === 'strict-no-exceptions' ? `Strict CPU runtime: ${result.blocking.length} blocking findings; no exceptions`
    : `${result.accepted.length} runtime-assessed findings; ${result.preAssessed.length} verified header assessments; ${result.blocking.length} blocking findings`);
  assert.equal(result.blocking.length, 0, 'Unassessed HIGH/CRITICAL/UNKNOWN findings');
}

if (require.main === module) main();
module.exports = { assess, verifyRuntime, assessMinimalWhisper, assessStrictLlamacpp, assessPatchedLlamacpp, ociConfigDigest };
