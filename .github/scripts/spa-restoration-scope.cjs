// The first restore must not invoke unrelated DB purges through broad CD filters.
// Later first-parent main releases use the original normal deployment decisions.
const { execFileSync } = require('node:child_process');
const BASE = 'dc0e604b27074b9950ec86fc8f58caf0904b7d8b';
const PROTECTED = ['apps/api/src', 'apps/api/scripts', 'apps/api/wrangler.jsonc',
  'apps/api/drizzle', 'apps/api/drizzle-d1', 'apps/api/drizzle.config.ts', 'apps/api/drizzle.d1.config.ts',
  'apps/api/Dockerfile', 'apps/api/package.json', 'apps/worker', 'apps/inference', 'apps/docs', 'packages', 'package.json', 'package-lock.json'];
// Only these exact reviewed Dockerfile bytes may accompany the initial Web
// restore. They repair scan failures; they do not enable worker/DB deployment.
const SECURITY_INPUTS = Object.freeze({
  'apps/worker/Dockerfile.onprem': 'd2696e40d523fbdc1252da6931d5c88ff86e6ff9',
  'apps/inference/whisper/Dockerfile': '11f4e0a8027f0ebc110ab32051563bb274e55349',
});
function admittedProtectedChanges(changes, entries) {
  return changes.every(name => Object.hasOwn(SECURITY_INPUTS, name) &&
    entries[name] === `100644 blob ${SECURITY_INPUTS[name]}\t${name}`);
}
function decide({ event, firstParent, protectedUnchanged }, normal) {
  if (event === 'workflow_run' && firstParent === BASE) {
    if (!protectedUnchanged) throw Error('SPA_RESTORATION_UNRELATED_RUNTIME_CHANGED');
    return { api: 'false', worker: 'false', migrate: 'false', docs: 'false', web: 'true' };
  }
  return normal;
}
module.exports = { decide, BASE, PROTECTED, SECURITY_INPUTS, admittedProtectedChanges };
if (require.main === module) {
  const { appendFileSync } = require('node:fs');
  const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const firstParent = git(['rev-parse', 'HEAD^1']);
  const names = ['api', 'worker', 'migrate', 'docs', 'web'];
  const normal = Object.fromEntries(names.map(name => [name, process.env.RELEASE_EVENT === 'workflow_dispatch' ? 'true' : process.env[`FILTER_${name.toUpperCase()}`]]));
  if (Object.values(normal).some(value => !['true', 'false'].includes(value))) throw Error('INVALID_RELEASE_FILTER');
  const changes = firstParent === BASE ? git(['diff', '--name-only', BASE, 'HEAD', '--', ...PROTECTED]).split('\n').filter(Boolean) : [];
  const entries = Object.fromEntries(changes.map(name => [name, git(['ls-tree', 'HEAD', '--', name])]));
  const protectedUnchanged = firstParent === BASE && admittedProtectedChanges(changes, entries);
  const value = decide({ event: process.env.RELEASE_EVENT, firstParent, protectedUnchanged }, normal);
  appendFileSync(process.env.GITHUB_OUTPUT, names.map(name => `${name}=${value[name]}\n`).join(''));
}
