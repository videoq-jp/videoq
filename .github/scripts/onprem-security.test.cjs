const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const ci = readFileSync(join(__dirname, '../workflows/ci.yml'), 'utf8');
const onprem = readFileSync(join(__dirname, '../workflows/onprem-validation.yml'), 'utf8');
const gate = ci.match(/^  ci-success:\n([\s\S]*?)(?=^  [\w-]+:)/m)[1];
const dependencies = gate.match(/needs: \[([^\]]+)\]/)[1].split(',').map(name => name.trim());
const script = gate.match(/node <<'NODE'\n([\s\S]*?)^\s+NODE$/m)[1];

function result(selected, result, basicResult = 'success', inferenceSelected = selected) {
  const jobs = Object.fromEntries(dependencies.map(name => [name, { result: 'success' }]));
  jobs.changes.outputs = { onprem: String(selected), inference: String(inferenceSelected) };
  jobs['onprem-validation'].result = result;
  jobs['local-inference-basic'].result = basicResult;
  let exitCode = 0;
  runInNewContext(script, {
    process: { env: { JOB_RESULTS: JSON.stringify(jobs) }, exit(code) { exitCode = code; } },
    console: { error() {} },
  }, { timeout: 100 });
  return exitCode;
}

test('the existing required CI gate includes on-prem validation', () => {
  assert.ok(dependencies.includes('onprem-validation'));
  assert.match(ci, /onprem-validation:\n[\s\S]*?uses: \.\/\.github\/workflows\/onprem-validation\.yml/);
  assert.match(onprem, /workflow_call:/);
  for (const [name, patterns] of Object.entries({
    onprem_lifecycle: ['charts/**', 'scripts/onprem/**/*.py', 'scripts/onprem/**/*.sh', 'scripts/onprem/**/*.mjs', 'scripts/onprem/**/requirements*.txt', 'apps/api/drizzle/**'],
    onprem: ['apps/security/openssl/**', 'apps/web/Dockerfile*', 'apps/worker/uv.lock', 'package-lock.json', '.github/runtime-versions.json'],
  })) {
    const filter = ci.match(new RegExp(`^            ${name}:\\n([\\s\\S]*?)(?=^            \\w+:)`, 'm'))[1];
    for (const pattern of patterns) assert.ok(filter.includes(`'${pattern}'`), pattern);
  }
  assert.equal(result(true, 'success'), 0);
  assert.equal(result(false, 'skipped'), 0);
  for (const status of ['failure', 'cancelled', 'skipped']) {
    assert.equal(result(true, status), 1, status);
  }
});

test('all on-prem images are scanned without hiding unfixed findings', () => {
  const scans = onprem.split(/(?=      - name:)/).filter(step => step.includes('uses: ./.github/actions/scan-image'));
  assert.equal(scans.length, 5);
  for (const scan of scans) assert.match(scan, /timeout-minutes: 15/);
  for (const component of ['api', 'worker', 'web', 'local-whisper']) {
    const scan = scans.find(step => step.includes(`source: docker:videoq-${component}:onprem-ci`));
    assert.ok(scan, component);
    assert.doesNotMatch(scan, /gate: assess/);
    assert.doesNotMatch(scan, /continue-on-error: true/);
  }
});

test('upstream vLLM replaces the engine build and fails closed on raw findings', () => {
  const upstream = readFileSync(join(__dirname, '../workflows/upstream-vllm.yml'), 'utf8');
  assert.match(onprem, /uses: \.\/\.github\/workflows\/upstream-vllm.yml/);
  assert.doesNotMatch(upstream, /docker build|trivy-config:|vex:/);
  assert.match(upstream, /gate: assess/);
  assert.match(upstream, /check-vllm-scan.cjs/);
  assert.match(upstream, /check-vllm-runtime.py/);
});

test('untrusted image builds have no production access and retain inventories', () => {
  assert.doesNotMatch(onprem, /secrets\.|secrets: inherit|environment:|id-token: write|packages: write|contents: write/);
  assert.match(onprem, /syft convert/);
  assert.match(onprem, /components=\(api worker web\)/);
  assert.match(onprem, /if-no-files-found: error/);
  for (const checkout of onprem.split(/(?=      - uses: actions\/checkout@)/).slice(1)) {
    assert.match(checkout, /persist-credentials: false/);
  }
});

test('the web build disables dependency lifecycle scripts', () => {
  const dockerfile = readFileSync(join(__dirname, '../../apps/web/Dockerfile'), 'utf8');
  const installs = dockerfile.match(/^RUN npm ci[^\n]*/gm);
  assert.ok(installs.length);
  for (const install of installs) assert.match(install, /--ignore-scripts/);
});


test('native basic checks are required when selected and use standard runners', () => {
  const basic = readFileSync(join(__dirname, '../workflows/local-inference-basic.yml'), 'utf8');
  assert.ok(dependencies.includes('local-inference-basic'));
  for (const status of ['failure', 'cancelled', 'skipped']) assert.equal(result(true, 'success', status), 1);
  assert.equal(result(false, 'skipped', 'skipped'), 0);
  assert.equal(result(true, 'success', 'skipped', false), 0);
  for (const status of ['failure', 'cancelled', 'skipped']) assert.equal(result(false, 'skipped', status, true), 1);
  for (const runner of ['ubuntu-24.04', 'ubuntu-24.04-arm', 'macos-15']) assert.ok(basic.includes(`"runner":"${runner}"`));
  // CI requires the Linux runners; macOS-15 runs as a separate advisory check outside CI Success.
  const job = id => ci.split(`\n  ${id}:\n`)[1].split(/\n  [a-z][\w-]*:\n/)[0];
  assert.match(job('local-inference-basic'), /platforms: linux/);
  // macOS-15 lives in its own workflow so a cancelled hosted runner cannot fail the CI run
  // conclusion that the On-prem Release source gate requires.
  assert.doesNotMatch(ci, /platforms: macos|local-inference-basic-macos:/);
  assert.ok(!dependencies.includes('local-inference-basic-macos'));
  const macos = readFileSync(join(__dirname, '../workflows/local-inference-basic-macos.yml'), 'utf8');
  assert.match(macos, /^name: Local Inference Basic \(macOS, advisory\)$/m);
  assert.match(macos, /uses: \.\/\.github\/workflows\/local-inference-basic\.yml\n    with:\n      platforms: macos/);
  assert.doesNotMatch(macos, /\bif:/);
  assert.match(macos, /push:\n    branches: \[main, develop\]\n    paths:/);
  assert.match(macos, /pull_request:\n    paths:/);
  const inferencePaths = ci.split('\n            inference:\n')[1].split(/\n            \w+:\n/)[0]
    .split('\n').map(line => line.trim()).filter(Boolean);
  const listAfter = block => { const lines = block.split('\n').map(line => line.trim()); const end = lines.findIndex(line => !line.startsWith('- ')); return lines.slice(0, end); };
  const [pushPaths, prPaths] = macos.split(/\n    paths:\n/).slice(1).map(listAfter);
  for (const paths of [pushPaths, prPaths]) assert.deepEqual(paths, [...inferencePaths, "- '.github/workflows/local-inference-basic-macos.yml'"]);
  const releaseTriggers = readdirSync(join(__dirname, '../workflows')).map(name => readFileSync(join(__dirname, '../workflows', name), 'utf8'))
    .filter(text => /workflow_run:/.test(text));
  assert.ok(releaseTriggers.length > 0);
  for (const text of releaseTriggers) assert.doesNotMatch(text, /Local Inference Basic/);
  assert.match(basic, /inputs\.platforms == 'linux' && '\[[^\]]*ubuntu-24\.04[^\]]*ubuntu-24\.04-arm[^\]]*\]'/);
  assert.doesNotMatch(basic.match(/inputs\.platforms == 'linux' && '(\[[^\]]*\])'/)[1], /macos/);
  assert.match(basic, /default: all/);
  // Separate groups keep the Linux and macOS calls from cancelling each other.
  assert.match(basic, /group: inference-basic-\$\{\{ inputs\.platforms \}\}-/);
  assert.ok(basic.indexOf('brew update') < basic.indexOf('brew install --force-bottle'));
  assert.match(basic, /workflow_call:/);
  assert.doesNotMatch(basic, /workflow_dispatch:|schedule:/);
  const operations = readFileSync(join(__dirname, '../workflows/operations.yml'), 'utf8');
  assert.match(operations, /workflow_dispatch:/);
  assert.match(operations, /17 2 \* \* 1/);
  assert.match(operations, /uses: \.\/\.github\/workflows\/local-inference-basic.yml/);
  assert.match(basic, /uv sync --locked --extra dev/);
  assert.doesNotMatch(basic, /self-hosted|secrets\.|secrets: inherit|id-token: write|packages: write|--gpus|download-ggml/);
});


test('upstream CPU images retain separate architecture scans and a verified assessment', () => {
  const cpu = onprem.slice(onprem.indexOf('  upstream-cpu-images:'));
  assert.match(cpu, /engine: \[llamacpp, whispercpp\]/);
  assert.match(cpu, /architecture: \[amd64, arm64\]/);
  assert.match(cpu, /steps.minimal_runtime.outcome == 'success'/);
  assert.match(cpu, /apps\/inference\/whispercpp\/verify_runtime.py/);
  assert.match(cpu, /apps\/inference\/llamacpp\/verify_runtime.py/);
  assert.match(cpu, /steps.llamacpp_runtime.outcome == 'success'/);
  assert.match(cpu, /runs-on:.*matrix.architecture == 'arm64'/);
  assert.doesNotMatch(cpu, /runs-on:.*matrix.engine == 'whispercpp'/);
  assert.doesNotMatch(cpu, /security-config:.*whispercpp\/security\/grype/);
  assert.match(cpu, /gate: strict/);
  assert.doesNotMatch(cpu, /gate:.*assess/);
  assert.match(cpu, /onprem-upstream-security\.cjs upstream-cpu-security\.json/);
  assert.doesNotMatch(cpu, /continue-on-error: true/);
});

test('the on-prem component honors explicit GPU input while Operations preserves daily GPU checks', () => {
  assert.match(onprem, /if: inputs\.validate_whisper_gpu\n/);
  assert.doesNotMatch(onprem, /github\.event_name == 'schedule'/);
  const operations = readFileSync(join(__dirname, '../workflows/operations.yml'), 'utf8');
  assert.match(operations, /validate_whisper_gpu: \$\{\{ github\.event_name == 'schedule' \|\| inputs\.validate_whisper_gpu == true \}\}/);
});

test('CI scans pinned upstream images only when their pins change, while Operations always does', () => {
  assert.match(onprem, /scan_upstream_images:\n\s+type: boolean\n\s+default: true/);
  const cpu = onprem.slice(onprem.indexOf('  upstream-cpu-images:'));
  assert.match(cpu, /^    if: inputs\.scan_upstream_images$/m);
  assert.doesNotMatch(onprem, /LLAMACPP_IMAGE|llamacpp-security-raw/);
  assert.match(cpu, /syft convert upstream-cpu-security.json.syft.json -o cyclonedx-json=upstream-cpu.cdx.json/);

  const filter = ci.match(/^            upstream_images:\n([\s\S]*?)(?=^            \w+:)/m)[1];
  for (const pattern of ['charts/videoq-inference/values.yaml', 'apps/inference/whispercpp/security/**',
    '.github/scripts/check-upstream-header-image.py']) {
    assert.ok(filter.includes(`'${pattern}'`), pattern);
  }
  assert.match(ci, /scan_upstream_images: \$\{\{ needs\.changes\.outputs\.upstream_images == 'true' \}\}/);
  const operations = readFileSync(join(__dirname, '../workflows/operations.yml'), 'utf8');
  assert.doesNotMatch(operations, /scan_upstream_images/);
});

test('normal on-prem validation reserves disk before building images or starting Kubernetes', () => {
  const steps = onprem.split(/(?=      - name:|      - uses:|      - run:)/);
  const reserve = steps.find(step => step.includes('name: Reserve disk for on-prem images and Kubernetes caches'));
  assert.ok(reserve);
  assert.doesNotMatch(reserve, /\bif:/);
  assert.match(reserve, /\/usr\/local\/lib\/android \/usr\/share\/dotnet \/opt\/ghc/);
  assert.ok(onprem.indexOf(reserve) < onprem.indexOf('      - uses: actions/setup-node@'));
});

// API and web carry no assessments except the 2026-12-30 interim not_affected
// statements for two unfixed Alpine CVEs, limited to the detected purls and a
// short mandatory expiry. Every other CVE, package or status stays blocking.
const interimAlpine = Object.freeze({
  'CVE-2026-157324': {justification: 'vulnerable_code_not_present', packages: {busybox: '1.37.0-r35', 'busybox-binsh': '1.37.0-r35', ssl_client: '1.38.0-r13'}},
  'CVE-2026-120664': {justification: 'vulnerable_code_not_in_execute_path', packages: {libssl3: '3.5.10-r0', libcrypto3: '3.5.10-r0'}},
});
function checkInterimAlpinePolicy(component, policy, readVex = path => JSON.parse(readFileSync(join(__dirname, '../..', path), 'utf8')), now = new Date()) {
  assert.deepEqual(Object.keys(policy).sort(), ['expiresAt', 'vex']);
  assert.deepEqual(policy.vex, [`apps/${component}/security/alpine-busybox-openssl.openvex.json`]);
  const expiry = new Date(policy.expiresAt);
  assert.ok(!Number.isNaN(expiry.valueOf()) && expiry > now, 'Interim Alpine assessment expired or invalid');
  const doc = readVex(policy.vex[0]);
  const reviewed = new Date(doc.timestamp);
  assert.ok(expiry - reviewed > 0 && expiry - reviewed <= 14 * 86400000, 'Interim Alpine assessment must expire within 14 days of review');
  assert.deepEqual(doc.statements.map(s => s.vulnerability.name).sort(), Object.keys(interimAlpine).sort());
  for (const statement of doc.statements) {
    const rule = interimAlpine[statement.vulnerability.name];
    assert.equal(statement.status, 'not_affected');
    assert.equal(statement.justification, rule.justification);
    assert.ok(statement.impact_statement);
    const products = statement.products.map(p => p['@id']);
    const expected = Object.entries(rule.packages).flatMap(([name, version]) => ['x86_64', 'aarch64']
      .map(arch => `pkg:apk/alpine/${name}@${version}?arch=${arch}&distro=alpine-3.24.4`));
    assert.deepEqual([...products].sort(), expected.sort());
  }
}
test('interim Alpine assessments reject anything beyond the two reviewed CVEs and purls', () => {
  for (const component of ['api', 'web']) {
    const policy = JSON.parse(readFileSync(join(__dirname, `../../apps/${component}/security/grype.json`), 'utf8'));
    const doc = JSON.parse(readFileSync(join(__dirname, '../..', policy.vex[0]), 'utf8'));
    const run = (p, d, now) => checkInterimAlpinePolicy(component, p, () => d, now);
    run(policy, doc);
    const clone = () => [structuredClone(policy), structuredClone(doc)];
    const cases = [
      ([p, d]) => { delete p.expiresAt; return [p, d]; },
      ([p, d]) => [p, d, new Date(new Date(p.expiresAt).valueOf() + 1)],
      ([p, d]) => { p.expiresAt = new Date(new Date(d.timestamp).valueOf() + 15 * 86400000).toISOString(); return [p, d]; },
      ([p, d]) => { p.ignore = []; return [p, d]; },
      ([p, d]) => { p.vex.push('apps/security/openssl/backports.openvex.json'); return [p, d]; },
      ([p, d]) => { d.statements[0].status = 'fixed'; return [p, d]; },
      ([p, d]) => { d.statements[0].justification = 'component_not_present'; return [p, d]; },
      ([p, d]) => { d.statements[0].vulnerability.name = 'CVE-2026-000001'; return [p, d]; },
      ([p, d]) => { d.statements.push(structuredClone(d.statements[0])); d.statements.at(-1).vulnerability.name = 'CVE-2026-000002'; return [p, d]; },
      ([p, d]) => { d.statements[0].products.push({'@id': 'pkg:apk/alpine/musl@1.2.6-r9?arch=x86_64&distro=alpine-3.24.4'}); return [p, d]; },
      ([p, d]) => { d.statements[1].products[0]['@id'] = d.statements[1].products[0]['@id'].replace('3.5.10-r0', '3.5.11-r0'); return [p, d]; },
    ];
    for (const mutate of cases) assert.throws(() => run(...mutate(clone())));
  }
});
test('API and web install signed official OpenSSL without legacy assessments in CI and releases', () => {
  const release = readFileSync(join(__dirname, '../workflows/onprem-release.yml'), 'utf8');
  const repair = require('./claude-dependency-repair.cjs');
  for (const component of ['api', 'web']) {
    const docker = readFileSync(join(__dirname, `../../apps/${component}/Dockerfile`), 'utf8');
    const repository = new URL(docker.match(/--repository ([^\s]+)/)[1]);
    assert.equal(repository.origin, 'https://dl-cdn.alpinelinux.org');
    assert.equal(repository.pathname, '/alpine/edge/main');
    assert.match(docker, /'libssl3=3\.5\.10-r0' 'libcrypto3=3\.5\.10-r0'/);
    assert.doesNotMatch(docker, /abuild-keygen|--allow-untrusted|security-packages/);
    checkInterimAlpinePolicy(component, JSON.parse(readFileSync(join(__dirname, `../../apps/${component}/security/grype.json`), 'utf8')));
    assert.ok(onprem.includes(`security-config: apps/${component}/security/grype.json`));
    assert.ok(release.includes(`'apps/${component}/security/grype.json'`));
    assert.equal(repair.sourceFile(`apps/${component}/security/grype.json`), false);
  }
  assert.equal(repair.sourceFile('apps/api/security/alpine-openssl.openvex.json'), false);
  assert.equal(repair.sourceFile('apps/security/openssl/backports.openvex.json'), false);
});
