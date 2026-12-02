// Matched local data and gzip delivery; before assets come from a separate build.
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPerformanceServer } from './performance-server.mjs';
import { createRendererServer } from './rsc-node-server.mjs';

const index = process.argv.indexOf('--control-dir');
if (index < 0) throw new Error('--control-dir must point to a separately built pre-migration dist');
const controlDist = resolve(process.argv[index + 1]);
const work = resolve(import.meta.dirname, '../node_modules/.cache/videoq-public-performance');
await mkdir(work, { recursive: true });
const control = createPerformanceServer({ dist: controlDist });
await new Promise(done => control.listen(0, '127.0.0.1', done));
let rendererOrigin;
const native = createPerformanceServer({ renderHtml: url => fetch(new URL(url.pathname + url.search, rendererOrigin)) });
await new Promise(done => native.listen(0, '127.0.0.1', done));
const nativeOrigin = `http://127.0.0.1:${native.address().port}`;
const renderer = await createRendererServer({ apiOrigin: nativeOrigin, release: 'public-lab', environment: 'test', fetchApi: request => fetch(request) });
await new Promise(done => renderer.listen(0, '127.0.0.1', done));
rendererOrigin = `http://127.0.0.1:${renderer.address().port}`;
const origins = { control: `http://127.0.0.1:${control.address().port}`, native: nativeOrigin, controlDist };
await writeFile(resolve(work, 'origins.json'), JSON.stringify(origins));
console.log(JSON.stringify(origins));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => {
  for (const server of [control, renderer, native]) { server.closeAllConnections(); await new Promise(done => server.close(done)); }
  process.exit(0);
});
