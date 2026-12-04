// Build-only synthetic render. Never connects to an account, database or external API.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';
import api from './fixtures/rsc-api.mjs';
import { automaticDiscoveryPaths, discoveryJavascript } from './rsc-discovery-budget.mjs';

const web = resolve(import.meta.dirname, '..');
const { default: renderer } = await import(pathToFileURL(resolve(web, 'build/rsc/server/index.js')).href);
const { id: release } = JSON.parse(await readFile(resolve(web, 'build/rsc/release.json'), 'utf8'));
const { default: assets } = await import(pathToFileURL(resolve(web, 'build/rsc/server/__vite_rsc_assets_manifest.js')).href);
const versionResponse = await renderer.fetch(new Request('https://build.invalid/videos.rsc', { headers: { Cookie: 'better-auth.session_token=member' } }), {
  apiOrigin: 'https://api.budget.invalid', fetchApi: request => api.fetch(request), release, environment: 'test',
});
const rootRecord = (await versionResponse.text()).split('\n').find(line => line.startsWith('0:{'));
const version = rootRecord && JSON.parse(rootRecord.slice(2)).clientVersion;
if (versionResponse.status !== 200 || typeof version !== 'string') throw new Error('Missing framework client version');
const documents = {};
const discovery = {};
const flight = {};
for (const [name, path] of [['dashboard', '/'], ['dashboard-en', '/en/'], ['video-library', '/videos'], ['video-library-en', '/en/videos'], ['course-list', '/videos/courses'], ['course-list-en', '/en/videos/courses'], ['course-detail', '/videos/courses/42'], ['course-detail-en', '/en/videos/courses/42'], ['shared-course', '/share/performance'], ['shared-course-en', '/en/share/performance']]) {
  // Exercise a full first library page and tag controls, not a one-row sample.
  const cookie = name.startsWith('shared-course') ? '' : 'better-auth.session_token=member' + ((name.startsWith('video-library') || name.startsWith('dashboard')) ? '; videoq.fixture.library=multi' : name.startsWith('course-list') ? '; videoq.fixture.courses=multi' : '');
  let response = await renderer.fetch(new Request(`https://build.invalid${path}`, { headers: { Cookie: cookie } }), {
    apiOrigin: 'https://api.budget.invalid', fetchApi: request => api.fetch(request), release, environment: 'test',
  });
  let renderedPath = path;
  if (name.startsWith('dashboard')) {
    const target = name.endsWith('-en') ? '/en/videos' : '/videos';
    if (response.status !== 302 || response.headers.get('Location') !== target) throw new Error(`Missing authenticated home redirect: ${name}`);
    renderedPath = target;
    response = await renderer.fetch(new Request(`https://build.invalid${target}`, { headers: { Cookie: cookie } }), {
      apiOrigin: 'https://api.budget.invalid', fetchApi: request => api.fetch(request), release, environment: 'test',
    });
  }
  const html = await response.text();
  if (response.status !== 200 || !html.includes(name.startsWith('course-list') ? 'Course 1' : '計測用の講義動画') || html.includes('/assets/LegacyApp-')) throw new Error(`Not a rendered server page: ${name}`);
  if (name.startsWith('video-library') || name.startsWith('dashboard')) {
    let cards = 0, statusBadges = 0;
    const visit = (node, insideCard = false) => {
      const attrs = Object.fromEntries((node.attrs ?? []).map(attribute => [attribute.name, attribute.value]));
      const card = Object.hasOwn(attrs, 'data-video-card');
      if (card) cards++;
      if (insideCard && attrs['data-slot'] === 'chip-label' && attrs['data-variant'] === 'filled-1') statusBadges++;
      for (const child of node.childNodes ?? []) visit(child, insideCard || card);
    };
    visit(parse(html));
    if (cards !== 24 || statusBadges !== 24) throw new Error(`Incomplete library budget fixture: ${name} (${cards} cards, ${statusBadges} statuses)`);
  }
  if (name.startsWith('course-list')) {
    let rows = 0, handles = 0;
    const visit = node => {
      const attrs = Object.fromEntries((node.attrs ?? []).map(attribute => [attribute.name, attribute.value]));
      if (Object.hasOwn(attrs, 'data-course-card')) rows++;
      if (node.tagName === 'button' && attrs['aria-roledescription'] === 'sortable') handles++;
      for (const child of node.childNodes ?? []) visit(child);
    };
    visit(parse(html));
    if (rows !== 24 || handles !== 24) throw new Error(`Incomplete course budget fixture: ${name} (${rows} rows, ${handles} handles)`);
  }
  documents[name] = html;
  const flightPath = renderedPath.endsWith('/') ? `${renderedPath}_.rsc` : `${renderedPath}.rsc`;
  const flightResponse = await renderer.fetch(new Request(`https://build.invalid${flightPath}`, { headers: { Cookie: cookie } }), {
    apiOrigin: 'https://api.budget.invalid', fetchApi: request => api.fetch(request), release, environment: 'test',
  });
  const payload = await flightResponse.text();
  if (flightResponse.status !== 200 || !payload.includes('"type":"render"')) throw new Error(`Missing initial Flight: ${name}`);
  flight[name] = { files: discoveryJavascript(payload, assets.clientReferenceDeps), payloadBytes: Buffer.byteLength(payload) };
  const paths = automaticDiscoveryPaths(html, renderedPath);
  if (paths.length) {
    const url = new URL('/.manifest', 'https://build.invalid');
    url.searchParams.set('paths', paths.join(','));
    url.searchParams.set('version', version);
    const manifest = await renderer.fetch(new Request(url), {
      apiOrigin: 'https://api.budget.invalid', fetchApi: request => api.fetch(request), release, environment: 'test',
    });
    const flight = await manifest.text();
    if (manifest.status !== 200 || !flight.includes('"type":"manifest"')) throw new Error(`Missing discovery manifest: ${name}`);
    discovery[name] = { paths, files: discoveryJavascript(flight, assets.clientReferenceDeps), payloadBytes: Buffer.byteLength(flight) };
  }
}
const directory = resolve(web, 'node_modules/.cache');
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, 'videoq-rsc-budget-documents.json'), JSON.stringify({ schemaVersion: 1, release,
  source: 'Actual built renderer with a synthetic per-route API (shared pages anonymous); private build accounting only.', documents, discovery, flight }));
