// Runs only from the verified main checkout, with the separately locked tools.
const { readFileSync, writeFileSync, existsSync, lstatSync, readdirSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { createHash } = require('node:crypto');
const { openSync, closeSync, fstatSync, constants } = require('node:fs');
function artifactBytes(file, limit = 64 * 1024 * 1024) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > limit) throw Error('WEB_NON_REGULAR_OR_OVERSIZE_FILE');
    return readFileSync(fd);
  } finally { closeSync(fd); }
}
const WEB_PROFILES = Object.freeze({
  rsc: { entry: 'apps/web/worker/rsc.ts', bundle: 'rsc.js' },
  'bridge-spa': { entry: 'apps/web/worker/retained-spa.ts', bundle: 'retained-spa.js' },
  'recovery-spa': { entry: 'apps/web/worker/retained-spa.ts', bundle: 'retained-spa.js' },
});

function deploymentConfig(original, component, artifactRoot, profile = 'rsc') {
  if (!['api', 'web', 'docs'].includes(component)) throw new Error('Unknown component');
  if (!Object.hasOwn(WEB_PROFILES, profile) || (component !== 'web' && profile !== 'rsc')) throw Error('Unknown web release profile');
  const production = component === 'docs' ? original : { ...original, ...original.env?.production };
  if (component !== 'docs') {
    // Wrangler bindings are non-inheritable. A development database must never
    // become the production target merely because env.production omits it.
    for (const key of ['vars', 'hyperdrive', 'r2_buckets', 'durable_objects', 'd1_databases', 'vectorize', 'ai', 'queues', 'workflows', 'services', 'version_metadata']) {
      if (!Object.hasOwn(original.env?.production ?? {}, key)) delete production[key];
    }
  }
  if (production.name !== `videoq-${component}`) throw new Error('Unexpected production Worker name');
  // Construct a new config instead of trusting a build-generated config. Do not
  // allow custom build hooks, containers, or programmatic configuration here.
  const keys = ['name', 'compatibility_date', 'compatibility_flags', 'workers_dev', 'preview_urls',
    'observability', 'vars', 'routes', 'hyperdrive', 'r2_buckets', 'durable_objects',
    'migrations', 'triggers', 'rules', 'd1_databases', 'vectorize', 'ai', 'queues', 'workflows', 'services', 'version_metadata', 'upload_source_maps'];
  const config = Object.fromEntries(keys.filter(key => Object.hasOwn(production, key)).map(key => [key, production[key]]));
  if (component !== 'docs') config.main = join(artifactRoot, component, 'worker', component === 'web' ? WEB_PROFILES[profile].bundle : 'index.js');
  if (component === 'web') {
    // Wrangler's bundle adds a content hash to this imported Text module.
    // Include it under its emitted name when uploading without rebundling.
    config.rules = [{ type: 'Text', globs: ['**/_headers', '**/*-_headers'], fallthrough: false }];
    config.preserve_file_names = true;
  }
  if (production.assets) config.assets = { ...production.assets, directory: join(artifactRoot, component, 'assets') };
  config.no_bundle = true;
  return config;
}

// Called before the credentialed release step. Profile/source are supplied by
// trusted workflow code; an artifact cannot select its own entry or profile.
function verifyWebRelease(artifactRoot, profile, source) {
  if (!Object.hasOwn(WEB_PROFILES, profile) || !/^[a-f0-9]{40}$/.test(source ?? '')) throw Error('EXPECTED_WEB_PROFILE_SOURCE_REQUIRED');
  const definition = WEB_PROFILES[profile];
  rejectSymlinks(artifactRoot);
  const manifestBytes = artifactBytes(join(artifactRoot, 'release-manifest.json'), 2 * 1024 * 1024);
  const manifest = JSON.parse(manifestBytes);
  if (manifest.kind !== 'retained-web-release' || manifest.schema !== 1 || manifest.profile !== profile ||
      manifest.entry !== definition.entry || manifest.bundle !== definition.bundle || manifest.lineage?.source !== source ||
      !/^[a-f0-9]{40}$/.test(manifest.lineage?.tree ?? '') ||
      manifest.lineage?.lockSha256 !== '80eb4c1905e90994e5225360cd0d61ec861122995d688d8112ecbd7d4280bbd3' ||
      manifest.retention?.archiveSha256 !== 'eca1f8cd5e000fe499c2ee2662d939a5a1088d7f13400dd51019f9deff3224d9') throw Error('WEB_PROFILE_LINEAGE_MISMATCH');
  if (!Array.isArray(manifest.files) || !manifest.files.length) throw Error('WEB_EMPTY_INVENTORY');
  const expected = new Set(); let size = manifestBytes.length;
  for (const file of manifest.files) {
    if (typeof file.path !== 'string' || !/^web\/(assets|worker)\//.test(file.path) || /[\\%:\x00-\x1f]/.test(file.path) ||
        file.path.split('/').some(part => !part || part === '.' || part === '..') || expected.has(file.path) ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 || !/^[a-f0-9]{64}$/.test(file.sha256)) throw Error('WEB_INVALID_INVENTORY');
    if (file.path.startsWith('web/assets/') && (/\.map$/.test(file.path) || /(?:^|\/)server(?:\/|\.)/.test(file.path))) throw Error('WEB_PRIVATE_ASSET');
    expected.add(file.path); size += file.bytes;
    if (size > 64 * 1024 * 1024) throw Error('WEB_ARTIFACT_CAPACITY');
    const bytes = artifactBytes(join(artifactRoot, file.path));
    if (bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw Error('WEB_ARTIFACT_HASH_MISMATCH');
  }
  const actual = [];
  function walk(dir, prefix = '') {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), name + '/');
      else if (!entry.isFile()) throw Error('WEB_NON_REGULAR_ARTIFACT');
      else if (name !== 'release-manifest.json') actual.push(name);
    }
  }
  walk(artifactRoot);
  if (actual.length !== expected.size || actual.some(name => !expected.has(name)) ||
      !expected.has(`web/worker/${definition.bundle}`) || !expected.has('web/assets/app-shell.html')) throw Error('WEB_UNDECLARED_ARTIFACT');
  return manifest;
}

function rejectSymlinks(directory) {
  if (!existsSync(directory)) throw new Error(`Missing deployment artifact: ${directory}`);
  if (lstatSync(directory).isSymbolicLink()) throw new Error(`Artifact symlink rejected: ${directory}`);
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (lstatSync(path).isSymbolicLink()) throw new Error(`Artifact symlink rejected: ${path}`);
    if (entry.isDirectory()) rejectSymlinks(path);
  }
}

if (require.main === module) {
  const [component, artifactDirectory, destination, profile = 'rsc', source] = process.argv.slice(2);
  if (!['api', 'web', 'docs'].includes(component)) throw new Error('Unknown component');
  const { parse } = require('../deploy-tools/node_modules/jsonc-parser');
  const errors = [];
  const original = parse(readFileSync(`apps/${component}/wrangler.jsonc`, 'utf8'), errors);
  if (errors.length) throw new Error('Invalid trusted Wrangler configuration');
  const artifactRoot = resolve(artifactDirectory);
  // Existing CI still exercises the original, unprofiled RSC bundle contract.
  // Production CD passes an explicit profile/source and must verify its manifest.
  if (component === 'web' && (process.argv[5] !== undefined || source !== undefined)) verifyWebRelease(artifactRoot, profile, source);
  rejectSymlinks(join(artifactRoot, component));
  const config = deploymentConfig(original, component, artifactRoot, profile);
  if (config.main && !existsSync(config.main)) throw new Error('Missing prebuilt Worker');
  if (config.assets && !existsSync(config.assets.directory)) throw new Error('Missing static assets');
  writeFileSync(destination, JSON.stringify(config, null, 2));
}

module.exports = { deploymentConfig, rejectSymlinks, verifyWebRelease, WEB_PROFILES };
