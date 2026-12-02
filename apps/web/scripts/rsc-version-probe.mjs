// Loopback-only two-release environment for real-browser skew/rollback checks.
// It builds a synthetic B client, snapshots both releases, then restores A.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequestListener } from '@remix-run/node-fetch-server';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createPerformanceServer } from './performance-server.mjs';

const web = resolve(import.meta.dirname, '..');
const work = resolve(web, 'node_modules/.cache/videoq-version-probe');
const build = resolve(web, 'build/rsc');
await mkdir(work, { recursive: true });
const require = createRequire(resolve(web, 'package.json'));
const cli = resolve(require.resolve('@react-router/dev/package.json'), '../bin.cjs');
const run = promisify(execFile);
async function snapshot(name) {
  const target = resolve(work, name);
  await rm(target, { recursive: true, force: true });
  await mkdir(target);
  for (const directory of ['client', 'server']) await cp(resolve(build, directory), resolve(target, directory), { recursive: true });
}
await snapshot('a');
// React Router discovers its route config relative to the Vite config project.
const config = resolve(web, '.rsc-version-probe.config.ts');
await writeFile(config, `import base from ${JSON.stringify(resolve(web, 'vite.rsc.config.ts'))};
export default async (env) => {const value=typeof base==='function'?await base(env):base;return {...value,root:${JSON.stringify(web)},plugins:[...value.plugins,{
name:'videoq-synthetic-release-b',transform(code,id){if(id.split('?')[0].endsWith('/entry.client.tsx'))return code+'\\nglobalThis.__videoqProbeRelease="b";';}
}]};};\n`, { flag: 'wx' });
try {
  await run(process.execPath, [cli, 'build', '--config', config], { cwd: web, maxBuffer: 8 * 1024 * 1024 });
  await snapshot('b');
} finally {
  await rm(config, { force: true });
  for (const directory of ['client', 'server']) {
    await rm(resolve(build, directory), { recursive: true, force: true });
    await cp(resolve(work, 'a', directory), resolve(build, directory), { recursive: true });
  }
}

const api = createPerformanceServer({ authenticated: false });
api.listen(0, '127.0.0.1');
await once(api, 'listening');
const apiOrigin = `http://127.0.0.1:${api.address().port}`;
const workers = [];
const origins = {};
for (const name of ['a', 'b']) {
  const worker = new Worker(new URL('./rsc-version-renderer.mjs', import.meta.url), { workerData: {
    apiOrigin, release: `synthetic-${name}`, environment: 'test',
    rendererPath: resolve(work, name, 'server/index.js'), client: resolve(work, name, 'client'), dist: resolve(work, name, 'client'),
  } });
  workers.push(worker);
  [origins[name]] = await once(worker, 'message');
}
const versions = {};
for (const name of ['a', 'b']) {
  const response = await fetch(origins[name] + '/en/login.rsc');
  versions[name] = (await response.text()).match(/"clientVersion":"([^"]+)"/)?.[1];
  assert.ok(versions[name]);
}
assert.notEqual(versions.a, versions.b, 'The synthetic releases must have different client builds');

let mode = 'a';
let documentSent = false;
const requests = [];
const gateway = createServer(createRequestListener(async (request) => {
  const url = new URL(request.url);
  if (url.pathname === '/__fixture/version') {
    if (request.method === 'POST') {
      const next = url.searchParams.get('mode');
      if (!['a', 'b', 'mixed', 'broken'].includes(next)) return new Response('Invalid mode', { status: 400 });
      mode = next; documentSent = false; requests.length = 0;
    }
    return Response.json({ mode, versions, requests }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const asset = url.pathname.startsWith('/assets/');
  const protocol = url.pathname.endsWith('.rsc') || url.pathname.endsWith('.manifest');
  let release = mode === 'a' ? 'a' : 'b';
  if ((mode === 'mixed' && !documentSent) || mode === 'broken') release = asset ? 'b' : 'a';
  if (!asset && !protocol && !url.pathname.startsWith('/api/')) documentSent = true;
  const target = new URL(url.pathname + url.search, url.pathname.startsWith('/api/') ? apiOrigin : origins[release]);
  const response = await fetch(new Request(target, request), { redirect: 'manual' });
  requests.push({ path: url.pathname, release, status: response.status });
  // Node fetch decodes compressed bodies; do not forward their wire validators.
  const headers = new Headers(response.headers);
  for (const key of ['content-encoding', 'content-length', 'transfer-encoding']) headers.delete(key);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}));
gateway.listen(0, '127.0.0.1');
await once(gateway, 'listening');
console.log(JSON.stringify({ url: `http://127.0.0.1:${gateway.address().port}`, versions,
  control: 'POST /__fixture/version?mode=a|b|mixed|broken', snapshotDirectory: work }));
async function close() {
  gateway.closeAllConnections(); gateway.close(); api.closeAllConnections(); api.close();
  await Promise.all(workers.map((worker) => worker.terminate()));
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void close(); });
