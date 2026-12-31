const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, symlinkSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { deploymentConfig, rejectSymlinks, BINDING_KEYS, RELEASED_BINDING_KEYS } = require('./deployment-config.cjs');

test('production bindings survive while build hooks and arbitrary entrypoints do not', () => {
  const result = deploymentConfig({
    name: 'videoq-api-dev', main: '/tmp/attacker.js', build: { command: 'steal-token' },
    containers: [{ image: 'attacker' }], compatibility_date: '2026-08-20',
    migrations: [{ tag: 'v1', new_sqlite_classes: ['Example'] }],
    env: { production: { name: 'videoq-api', vars: { ENVIRONMENT: 'production' },
      ai: { binding: 'AI' }, hyperdrive: [{ binding: 'HYPERDRIVE', id: 'trusted' }], build: { command: 'evil' } } },
  }, 'api', '/artifacts');
  assert.equal(result.main, '/artifacts/api/worker/index.js');
  assert.equal(result.no_bundle, true);
  assert.equal(result.vars.ENVIRONMENT, 'production');
  assert.equal(result.hyperdrive[0].id, 'trusted');
  assert.deepEqual(result.ai, { binding: 'AI' });
  assert.equal(result.migrations[0].tag, 'v1');
  assert.equal(result.build, undefined);
  assert.equal(result.containers, undefined);
  assert.equal(result.env, undefined);
});

test('static assets cannot redirect the deployment tool outside the artifact', () => {
  const result = deploymentConfig({ name: 'videoq-docs', assets: { directory: '/etc', html_handling: 'force-trailing-slash' } }, 'docs', '/artifacts');
  assert.equal(result.assets.directory, '/artifacts/docs/assets');
  assert.equal(result.assets.html_handling, 'force-trailing-slash');
  assert.equal(result.main, undefined);
  assert.throws(() => deploymentConfig({ name: 'another-account' }, 'docs', '/artifacts'));
});

test('web uploads include the hashed Text module imported by the prebuilt Worker', () => {
  const result = deploymentConfig({ name: 'videoq-web', env: { production: { name: 'videoq-web' } } }, 'web', '/artifacts');
  assert.ok(result.rules.some(rule => rule.type === 'Text' && rule.globs.includes('**/*-_headers')));
  assert.equal(result.preserve_file_names, true);
});

test('symlinked artifacts fail before credentials are used', () => {
  const directory = mkdtempSync(join(tmpdir(), 'deployment-config-'));
  try {
    symlinkSync('/etc', join(directory, 'escape'));
    assert.throws(() => rejectSymlinks(directory), /symlink rejected/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});


test('D1 cutover upload carries the exact production database and both vector indexes', () => {
  const production = {
    name: 'videoq-api', vars: { ENVIRONMENT: 'production', DEPLOYMENT_EDITION: 'cloud', PERSISTENCE_BACKEND: 'd1', MIGRATION_TRAFFIC_STATE: 'paused' },
    d1_databases: [{ binding: 'DB', database_name: 'production-copy', database_id: '11111111-2222-4333-8444-555555555555', migrations_dir: 'drizzle-d1' }],
    vectorize: [{ binding: 'SCENE_VECTORIZE_1536', index_name: 'production-1536' }, { binding: 'SCENE_VECTORIZE_768', index_name: 'production-768' }],
  };
  const result = deploymentConfig({ name: 'videoq-api-dev', env: { production } }, 'api', '/artifacts');
  assert.deepEqual(result.d1_databases, production.d1_databases);
  assert.deepEqual(result.vectorize, production.vectorize);
  assert.equal(result.vars.MIGRATION_TRAFFIC_STATE, 'paused');
  assert.equal(result.vars.PERSISTENCE_BACKEND, 'd1');
  assert.equal(result.hyperdrive, undefined);
});

test('omitted production bindings do not inherit development data stores or variables', () => {
  const original = { name: 'videoq-api-dev', ai: { binding: 'DEV_AI' }, vars: { ENVIRONMENT: 'development' },
    d1_databases: [{ binding: 'DB', database_id: 'development' }], vectorize: [{ binding: 'SCENE_VECTORIZE_1536', index_name: 'development' }],
    hyperdrive: [{ binding: 'HYPERDRIVE', id: 'development' }], r2_buckets: [{ binding: 'VIDEO_BUCKET', bucket_name: 'development' }],
    durable_objects: { bindings: [{ name: 'TASK_SCHEDULER', class_name: 'DevOnly' }] },
    env: { production: { name: 'videoq-api' } } };
  const result = deploymentConfig(original, 'api', '/artifacts');
  for (const key of ['vars', 'd1_databases', 'vectorize', 'hyperdrive', 'r2_buckets', 'durable_objects', 'ai']) assert.equal(result[key], undefined);
});

test('the production API exposes the signed worker persistence path through its narrowly scoped route', () => {
  const source = require('node:fs').readFileSync('apps/api/wrangler.jsonc', 'utf8');
  const production = source.slice(source.indexOf('"production": {'));
  const routes = production.match(/"routes"\s*:\s*\[([\s\S]*?)\]/)?.[1];
  assert.ok(routes);
  assert.match(routes, /"pattern"\s*:\s*"videoq\.jp\/internal\/worker\/\*"/);
  assert.doesNotMatch(routes, /"pattern"\s*:\s*"videoq\.jp\/internal\/\*"/);
  assert.match(production, /"workers_dev"\s*:\s*false/);
  const expected = [{ pattern: 'videoq.jp/internal/worker/*', zone_name: 'videoq.jp' }];
  const result = deploymentConfig({ env: { production: { name: 'videoq-api', routes: expected, workers_dev: false } } }, 'api', '/artifacts');
  assert.deepEqual(result.routes, expected);
  assert.equal(result.workers_dev, false);
});

test('prebuilt API uploads retain production queues and Workflows without inheriting development ones', () => {
  const queues = { producers: [{ binding: 'SEARCH_JOBS', queue: 'search-prod' }], consumers: [{ queue: 'search-prod' }] };
  const workflows = [{ binding: 'SEARCH_INDEX_WORKFLOW', name: 'search-prod', class_name: 'SearchIndexWorkflow' }];
  const original = { name: 'videoq-api-dev', queues: { producers: [{ binding: 'DEV_QUEUE', queue: 'dev' }] },
    workflows: [{ binding: 'DEV_WORKFLOW', name: 'dev', class_name: 'Dev' }],
    env: { production: { name: 'videoq-api', queues, workflows } } };
  const result = deploymentConfig(original, 'api', '/artifacts');
  assert.deepEqual(result.queues, queues);
  assert.deepEqual(result.workflows, workflows);
  delete original.env.production.queues;
  delete original.env.production.workflows;
  const omitted = deploymentConfig(original, 'api', '/artifacts');
  assert.equal(omitted.queues, undefined);
  assert.equal(omitted.workflows, undefined);
});

test('production send_email and service bindings reach the release instead of being dropped', () => {
  const api = deploymentConfig({
    name: 'videoq-api-dev', send_email: [{ name: 'DEV_EMAIL' }],
    env: { production: { name: 'videoq-api',
      send_email: [{ name: 'INVITATION_EMAIL', allowed_sender_addresses: ['noreply@videoq.jp'] }] } },
  }, 'api', '/artifacts');
  assert.deepEqual(api.send_email, [{ name: 'INVITATION_EMAIL', allowed_sender_addresses: ['noreply@videoq.jp'] }]);
  const web = deploymentConfig({
    name: 'videoq-web-dev', services: [{ binding: 'API', service: 'videoq-api-dev' }],
    env: { production: { name: 'videoq-web', services: [{ binding: 'API', service: 'videoq-api' }] } },
  }, 'web', '/artifacts');
  assert.deepEqual(web.services, [{ binding: 'API', service: 'videoq-api' }]);
  // Non-inheritable: a development binding never becomes the production one.
  const omitted = deploymentConfig({ name: 'videoq-api-dev', send_email: [{ name: 'DEV_EMAIL' }],
    services: [{ binding: 'API', service: 'videoq-api-dev' }], env: { production: { name: 'videoq-api' } } }, 'api', '/artifacts');
  assert.equal(omitted.send_email, undefined);
  assert.equal(omitted.services, undefined);
});

test('a production binding the release cannot carry stops the deployment', () => {
  for (const [key, value] of [['kv_namespaces', [{ binding: 'KV', id: 'x' }]], ['browser', { binding: 'BROWSER' }],
    ['unsafe', { bindings: [{ name: 'X', type: 'x' }] }], ['ratelimits', [{ name: 'LIMIT' }]]]) {
    assert.throws(() => deploymentConfig({ name: 'videoq-api-dev', env: { production: { name: 'videoq-api', [key]: value } } }, 'api', '/artifacts'),
      new RegExp(`Unsupported production binding: ${key}`));
    assert.throws(() => deploymentConfig({ name: 'videoq-docs', [key]: value }, 'docs', '/artifacts'),
      new RegExp(`Unsupported production binding: ${key}`));
  }
  // Empty declarations and development-only bindings do not reach production.
  assert.doesNotThrow(() => deploymentConfig({ name: 'videoq-api-dev', kv_namespaces: [{ binding: 'KV', id: 'dev' }],
    env: { production: { name: 'videoq-api', kv_namespaces: [], unsafe: {} } } }, 'api', '/artifacts'));
});

test('every released binding key is copied and every other binding key is rejected', () => {
  for (const key of RELEASED_BINDING_KEYS) assert.ok(BINDING_KEYS.includes(key), key);
  const production = Object.fromEntries(RELEASED_BINDING_KEYS.map(key => [key, key === 'ai' || key === 'version_metadata' ? { binding: 'X' }
    : key === 'durable_objects' ? { bindings: [{ name: 'X', class_name: 'X' }] } : [{ binding: 'X' }]]));
  const result = deploymentConfig({ name: 'videoq-api-dev', env: { production: { name: 'videoq-api', ...production } } }, 'api', '/artifacts');
  for (const key of RELEASED_BINDING_KEYS) assert.deepEqual(result[key], production[key], key);
});

test('the production API and web configs declare the bindings the release must carry', () => {
  const production = file => { const source = require('node:fs').readFileSync(file, 'utf8'); return source.slice(source.indexOf('"production": {')); };
  assert.match(production('apps/api/wrangler.jsonc'), /"send_email"[\s\S]*"name": "INVITATION_EMAIL"/);
  assert.match(production('apps/web/wrangler.jsonc'), /"services": \[\{ "binding": "API", "service": "videoq-api" \}\]/);
});

test('the support mail Worker releases its top-level config with AI and its Workflow only', () => {
  // The security test job does not install .github/deploy-tools; this config only has full-line comments.
  const source = require('node:fs').readFileSync('apps/support-mail/wrangler.jsonc', 'utf8');
  const original = JSON.parse(source.replace(/^\s*\/\/.*$/gm, ''));
  const result = deploymentConfig(original, 'support-mail', '/artifacts');
  assert.equal(result.name, 'videoq-support-mail');
  assert.equal(result.main, '/artifacts/support-mail/worker/index.js');
  assert.deepEqual(result.ai, { binding: 'AI' });
  assert.deepEqual(result.workflows, [{ binding: 'TRIAGE_WORKFLOW', name: 'videoq-support-mail-triage', class_name: 'SupportTriageWorkflow' }]);
  assert.equal(result.vars.SUPPORT_ADDRESS.endsWith('@videoq.jp'), true);
  // Secrets come from Secrets Store references added by the release script, never from this config.
  assert.equal(Object.hasOwn(result, 'secrets_store_secrets'), false);
  assert.equal(result.no_bundle, true);
});

test('a single-environment Worker cannot smuggle bindings through env', () => {
  assert.throws(() => deploymentConfig({ name: 'videoq-support-mail', env: { production: { ai: { binding: 'AI' } } } }, 'support-mail', '/artifacts'),
    /must not declare env/);
  assert.throws(() => deploymentConfig({ name: 'videoq-support-mail', kv_namespaces: [{ binding: 'X', id: 'x' }] }, 'support-mail', '/artifacts'),
    /Unsupported production binding: kv_namespaces/);
});
