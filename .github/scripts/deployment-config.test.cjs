const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, symlinkSync, rmSync, mkdirSync, writeFileSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { deploymentConfig, rejectSymlinks, verifyWebRelease, WEB_PROFILES } = require('./deployment-config.cjs');
const { createHash } = require('node:crypto');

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
  assert.equal(result.main, '/artifacts/web/worker/rsc.js');
});

test('RSC production artifacts carry API binding, version metadata and server source maps', () => {
  const original = { name: 'videoq-web-dev', services: [{ binding: 'API', service: 'videoq-api-dev' }],
    version_metadata: { binding: 'DEV_VERSION' }, upload_source_maps: true,
    env: { production: { name: 'videoq-web', services: [{ binding: 'API', service: 'videoq-api' }], version_metadata: { binding: 'VERSION' } } } };
  const production = deploymentConfig(original, 'web', '/artifacts');
  assert.deepEqual(production.services, [{ binding: 'API', service: 'videoq-api' }]);
  assert.deepEqual(production.version_metadata, { binding: 'VERSION' });
  assert.equal(production.upload_source_maps, true);
  delete original.env.production.services;
  delete original.env.production.version_metadata;
  const missing = deploymentConfig(original, 'web', '/artifacts');
  assert.equal(missing.services, undefined);
  assert.equal(missing.version_metadata, undefined);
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

test('profiles select only source-allowlisted entries; default stays RSC', () => {
  // Deployment policy tests run with only the separately locked deploy-tools,
  // so they must not import application build dependencies.
  const producer = readFileSync('apps/web/scripts/assemble-retained-release.mjs', 'utf8');
  for (const definition of Object.values(WEB_PROFILES)) {
    assert.ok(producer.includes(`entry: '${definition.entry}', bundle: '${definition.bundle}'`));
  }
  const original = { name: 'videoq-web', assets: { directory: 'untrusted' } };
  for (const [profile, definition] of Object.entries(WEB_PROFILES)) {
    const result = deploymentConfig(original, 'web', '/artifacts', profile);
    assert.equal(result.main, '/artifacts/web/worker/' + definition.bundle);
    assert.equal(result.assets.directory, '/artifacts/web/assets');
  }
  assert.throws(() => deploymentConfig(original, 'web', '/artifacts', '../index.js'));
  assert.throws(() => deploymentConfig({ name: 'videoq-api' }, 'api', '/artifacts', 'bridge-spa'));
});
test('release verifier binds every entry to trusted profile/source and refuses renamed SPA manifests', () => {
  for (const profile of ['constructor', '__proto__', 'toString']) assert.throws(() => verifyWebRelease('/unused', profile, 'a'.repeat(40)), /EXPECTED_WEB_PROFILE_SOURCE/);
  const root = mkdtempSync(join(tmpdir(), 'web-artifact-'));
  try {
    mkdirSync(join(root, 'web/worker'), { recursive: true }); mkdirSync(join(root, 'web/assets'), { recursive: true });
    const files = [['web/worker/retained-spa.js', 'export default {}'], ['web/assets/app-shell.html', '<div id="root"></div>']].map(([path, value]) => {
      writeFileSync(join(root, path), value); return { path, bytes: Buffer.byteLength(value), sha256: createHash('sha256').update(value).digest('hex') };
    });
    const manifest = { schema: 1, kind: 'retained-web-release', profile: 'bridge-spa', ...WEB_PROFILES['bridge-spa'],
      lineage: { source: 'a'.repeat(40), tree: 'b'.repeat(40), lockSha256: '31d5976961bb36688a12fa264b095a3d88cfc81e4c8dc41919e5b46de74778db' },
      retention: { archiveSha256: 'eca1f8cd5e000fe499c2ee2662d939a5a1088d7f13400dd51019f9deff3224d9' }, files };
    const save = () => writeFileSync(join(root, 'release-manifest.json'), JSON.stringify(manifest)); save();
    assert.equal(verifyWebRelease(root, 'bridge-spa', 'a'.repeat(40)).profile, 'bridge-spa');
    assert.equal(manifest.lineage.lockSha256, createHash('sha256').update(readFileSync('package-lock.json')).digest('hex'));
    manifest.lineage.lockSha256 = 'f18961394eea0158b24984118cf08e5575ef2b03c3e91c36d58d7657fb79c1bf'; save();
    assert.throws(() => verifyWebRelease(root, 'bridge-spa', 'a'.repeat(40)), /LINEAGE/);
    manifest.lineage.lockSha256 = '31d5976961bb36688a12fa264b095a3d88cfc81e4c8dc41919e5b46de74778db';
    manifest.retention.archiveSha256 = '0'.repeat(64); save();
    assert.throws(() => verifyWebRelease(root, 'bridge-spa', 'a'.repeat(40)), /LINEAGE/);
    manifest.retention.archiveSha256 = 'eca1f8cd5e000fe499c2ee2662d939a5a1088d7f13400dd51019f9deff3224d9'; save();
    for (const [profile, source] of [['rsc', 'a'.repeat(40)], ['recovery-spa', 'a'.repeat(40)], ['bridge-spa', 'c'.repeat(40)]]) assert.throws(() => verifyWebRelease(root, profile, source), /LINEAGE/);
    manifest.entry = WEB_PROFILES.rsc.entry; save(); assert.throws(() => verifyWebRelease(root, 'bridge-spa', 'a'.repeat(40)), /LINEAGE/);
    manifest.entry = WEB_PROFILES['bridge-spa'].entry; save();
    writeFileSync(join(root, files[0].path), 'tampered'); assert.throws(() => verifyWebRelease(root, 'bridge-spa', 'a'.repeat(40)), /HASH_MISMATCH/);
    writeFileSync(join(root, files[0].path), 'export default {}');
    writeFileSync(join(root, 'web/worker/extra'), 'hidden'); assert.throws(() => verifyWebRelease(root, 'bridge-spa', 'a'.repeat(40)), /UNDECLARED/);
    rmSync(join(root, 'web/worker/extra')); symlinkSync('/etc/passwd', join(root, 'escape')); assert.throws(() => verifyWebRelease(root, 'bridge-spa', 'a'.repeat(40)), /symlink/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('profile-only producer cannot dispatch/deploy or obtain production credentials', () => {
  const source = readFileSync('.github/workflows/rsc-retained-build.yml', 'utf8');
  assert.doesNotMatch(source, /workflow_dispatch|workflow_call|pull_request_target|environment:|secrets\.|terraform|wrangler (?:publish|upload)|versions upload/);
  assert.match(source, /retention-days: 7/); assert.match(source, /actions: read/);
});
