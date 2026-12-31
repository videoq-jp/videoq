// The first restore must not invoke unrelated DB purges through broad CD filters.
// Keep the restriction until a successful CD advances the deployment baseline.
const { execFileSync } = require('node:child_process');
const BASE = 'dc0e604b27074b9950ec86fc8f58caf0904b7d8b';
const PROTECTED = ['apps/api/src', 'apps/api/scripts', 'apps/api/wrangler.jsonc',
  'apps/api/drizzle', 'apps/api/drizzle-d1', 'apps/api/drizzle.config.ts', 'apps/api/drizzle.d1.config.ts',
  'apps/api/Dockerfile', 'apps/api/package.json', 'apps/worker', 'apps/inference', 'apps/docs', 'packages', 'package.json', 'package-lock.json'];
// Only these exact reviewed Dockerfile bytes may accompany the initial Web
// restore. They repair scan failures; they do not enable worker/DB deployment.
const SECURITY_INPUTS = Object.freeze({
  'apps/api/scripts/acceptance/cloud-control.mjs': '902d16bdfea4560af8a174b126b7790d7b00cc53',
  'apps/api/scripts/acceptance/cloudflare-token.mjs': '7e7d72b535ad781b63c90a67b04ab3692f90fafd',
  'apps/api/scripts/acceptance/collect-d1-insights.mjs': 'a9a2e3ad31cf952235059e1103233d4a5438e4eb',
  'apps/api/scripts/acceptance/io-boundary.test.mjs': 'c31de364aba10fab012657e9622fd281371c5e5e',
  'apps/api/scripts/acceptance/verify-read-replay-cleanup.mjs': 'dc5c108c31bb3237d8195cb6d1694ebeb152badc',
  'package.json': '6a340c15d8e036067e7701ddc950c6259ea4af3a',
  'package-lock.json': '7cd4845e6731a2e967a6c05bb31780d5eaef68ca',
  'apps/worker/Dockerfile.onprem': 'd2696e40d523fbdc1252da6931d5c88ff86e6ff9',
  'apps/inference/whisper/Dockerfile': '11f4e0a8027f0ebc110ab32051563bb274e55349',
});
function admittedProtectedChanges(changes, entries) {
  return changes.every(name => Object.hasOwn(SECURITY_INPUTS, name)) &&
    Object.entries(SECURITY_INPUTS).every(([name, blob]) =>
      entries[name] === `100644 blob ${blob}\t${name}`);
}
function decide({ event, deploymentBase, protectedUnchanged }, normal) {
  if (event === 'workflow_run' && deploymentBase === BASE) {
    if (!protectedUnchanged) throw Error('SPA_RESTORATION_UNRELATED_RUNTIME_CHANGED');
    return { api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true', support_mail: 'false' };
  }
  return normal;
}
module.exports = { decide, BASE, PROTECTED, SECURITY_INPUTS, admittedProtectedChanges };
if (require.main === module) {
  const { appendFileSync } = require('node:fs');
  const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const deploymentBase = process.env.DEPLOYMENT_BASE;
  if (process.env.RELEASE_EVENT === 'workflow_run' && !/^[a-f0-9]{40}$/.test(deploymentBase || '')) throw Error('INVALID_DEPLOYMENT_BASE');
  if (process.env.RELEASE_EVENT === 'workflow_run') {
    try {
      git(['cat-file', '-e', `${deploymentBase}^{commit}`]);
      git(['merge-base', '--is-ancestor', deploymentBase, 'HEAD']);
    } catch {
      throw Error('INVALID_DEPLOYMENT_BASE_ANCESTRY');
    }
  }
  const names = ['api', 'worker', 'migrate', 'docs', 'web', 'support_mail'];
  const normal = Object.fromEntries(names.map(name => [name, process.env.RELEASE_EVENT === 'workflow_dispatch' ? 'true' : process.env[`FILTER_${name.toUpperCase()}`]]));
  if (Object.values(normal).some(value => !['true', 'false'].includes(value))) throw Error('INVALID_RELEASE_FILTER');
  const changes = deploymentBase === BASE ? git(['diff', '--name-only', BASE, 'HEAD', '--', ...PROTECTED]).split('\n').filter(Boolean) : [];
  const entries = Object.fromEntries([...new Set([...changes, ...Object.keys(SECURITY_INPUTS)])].map(name => [name, git(['ls-tree', 'HEAD', '--', name])]));
  const protectedUnchanged = deploymentBase === BASE && admittedProtectedChanges(changes, entries);
  const value = decide({ event: process.env.RELEASE_EVENT, deploymentBase, protectedUnchanged }, normal);
  appendFileSync(process.env.GITHUB_OUTPUT, names.map(name => `${name}=${value[name]}\n`).join(''));
}
