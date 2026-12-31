// Runs only from the verified main checkout, with the separately locked tools.
const { readFileSync, writeFileSync, existsSync, lstatSync, readdirSync } = require('node:fs');
const { resolve, join } = require('node:path');

// Every Wrangler key that creates a Worker binding (wrangler 4.173 config schema:
// the keys marked "not automatically inherited", minus vars/define/secrets and
// non-binding deployment settings, plus durable_objects, version_metadata,
// logfwdr and k2). A binding key the release does not carry must stop the
// release: on 2026-12-30 send_email was dropped here without an error, and the
// API shipped without its INVITATION_EMAIL binding. services was dropped the
// same way, so the web Worker has run without its API binding since #2178.
const BINDING_KEYS = ['kv_namespaces', 'send_email', 'queues', 'r2_buckets', 'd1_databases', 'vectorize',
  'ai_search_namespaces', 'ai_search', 'agent_memory', 'hyperdrive', 'services', 'analytics_engine_datasets',
  'browser', 'analytics', 'ai', 'images', 'media', 'otlp', 'stream', 'unsafe', 'mtls_certificates',
  'dispatch_namespaces', 'pipelines', 'secrets_store_secrets', 'artifacts', 'unsafe_hello_world', 'flagship',
  'realtimekit', 'ratelimits', 'worker_loaders', 'vpc_services', 'vpc_networks', 'oidc_tokens',
  'federated_credentials', 'workflows', 'durable_objects', 'version_metadata', 'logfwdr', 'k2', 'connect',
  'wasm_modules', 'text_blobs', 'data_blobs'];
// Binding keys copied into the deployment config and converted by
// terraform-cloudflare-release.cjs.
const RELEASED_BINDING_KEYS = ['hyperdrive', 'r2_buckets', 'durable_objects', 'd1_databases', 'vectorize', 'ai',
  'queues', 'workflows', 'version_metadata', 'send_email', 'services'];
const configured = value => Array.isArray(value) ? value.length > 0
  : value !== undefined && value !== null && (typeof value !== 'object' || Object.keys(value).length > 0);

// Workers whose wrangler.jsonc has no environments: the top level is production.
const SINGLE_ENVIRONMENT = ['docs', 'support-mail'];

function deploymentConfig(original, component, artifactRoot) {
  if (!['api', 'web', 'docs', 'support-mail'].includes(component)) throw new Error('Unknown component');
  const single = SINGLE_ENVIRONMENT.includes(component);
  if (single && original.env) throw new Error('Single-environment Worker must not declare env');
  const production = single ? original : { ...original, ...original.env?.production };
  // Non-inheritable keys apply to production only when env.production sets them.
  const productionSource = single ? original : (original.env?.production ?? {});
  for (const key of BINDING_KEYS) {
    if (!RELEASED_BINDING_KEYS.includes(key) && configured(productionSource[key])) {
      throw new Error(`Unsupported production binding: ${key}`);
    }
  }
  if (!single) {
    // Wrangler bindings are non-inheritable. A development database must never
    // become the production target merely because env.production omits it.
    for (const key of ['vars', 'hyperdrive', 'r2_buckets', 'durable_objects', 'd1_databases', 'vectorize', 'ai', 'queues', 'workflows', 'send_email', 'services']) {
      if (!Object.hasOwn(original.env?.production ?? {}, key)) delete production[key];
    }
  }
  if (production.name !== `videoq-${component}`) throw new Error('Unexpected production Worker name');
  // Construct a new config instead of trusting a build-generated config. Do not
  // allow custom build hooks, containers, or programmatic configuration here.
  const keys = ['name', 'compatibility_date', 'compatibility_flags', 'workers_dev', 'preview_urls',
    'observability', 'vars', 'routes', 'hyperdrive', 'r2_buckets', 'durable_objects',
    'migrations', 'triggers', 'rules', 'd1_databases', 'vectorize', 'ai', 'queues', 'workflows', 'version_metadata',
    'send_email', 'services'];
  const config = Object.fromEntries(keys.filter(key => Object.hasOwn(production, key)).map(key => [key, production[key]]));
  if (component !== 'docs') config.main = join(artifactRoot, component, 'worker', 'index.js');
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

function rejectSymlinks(directory) {
  if (!existsSync(directory)) throw new Error(`Missing deployment artifact: ${directory}`);
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (lstatSync(path).isSymbolicLink()) throw new Error(`Artifact symlink rejected: ${path}`);
    if (entry.isDirectory()) rejectSymlinks(path);
  }
}

if (require.main === module) {
  const [component, artifactDirectory, destination] = process.argv.slice(2);
  if (!['api', 'web', 'docs', 'support-mail'].includes(component)) throw new Error('Unknown component');
  const { parse } = require('../deploy-tools/node_modules/jsonc-parser');
  const errors = [];
  const original = parse(readFileSync(`apps/${component}/wrangler.jsonc`, 'utf8'), errors);
  if (errors.length) throw new Error('Invalid trusted Wrangler configuration');
  const artifactRoot = resolve(artifactDirectory);
  rejectSymlinks(join(artifactRoot, component));
  if (component === 'web') {
    const source = process.argv[5] ?? require('node:child_process').execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    require('./spa-release-manifest.cjs').verify(artifactRoot, source);
  }
  const config = deploymentConfig(original, component, artifactRoot);
  if (config.main && !existsSync(config.main)) throw new Error('Missing prebuilt Worker');
  if (config.assets && !existsSync(config.assets.directory)) throw new Error('Missing static assets');
  writeFileSync(destination, JSON.stringify(config, null, 2));
}

module.exports = { deploymentConfig, rejectSymlinks, BINDING_KEYS, RELEASED_BINDING_KEYS };
