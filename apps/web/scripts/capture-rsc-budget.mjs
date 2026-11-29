// Build-only synthetic render. Never connects to an account, database or external API.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import api from './fixtures/rsc-api.mjs';

const web = resolve(import.meta.dirname, '..');
const { default: renderer } = await import(pathToFileURL(resolve(web, 'build/rsc/server/index.js')).href);
const { id: release } = JSON.parse(await readFile(resolve(web, 'build/rsc/release.json'), 'utf8'));
const documents = {};
for (const [name, path] of [['dashboard', '/'], ['dashboard-en', '/en/']]) {
  const response = await renderer.fetch(new Request(`https://build.invalid${path}`, { headers: { Cookie: 'better-auth.session_token=member' } }), {
    apiOrigin: 'https://api.budget.invalid', fetchApi: request => api.fetch(request), release, environment: 'test',
  });
  const html = await response.text();
  if (response.status !== 200 || !html.includes('計測用の講義動画') || html.includes('/assets/LegacyApp-')) throw new Error(`Not a rendered dashboard: ${name}`);
  documents[name] = html;
}
const directory = resolve(web, 'node_modules/.cache');
await mkdir(directory, { recursive: true });
await writeFile(resolve(directory, 'videoq-rsc-budget-documents.json'), JSON.stringify({ schemaVersion: 1, release,
  source: 'Actual built renderer with a synthetic authenticated API; private build accounting only.', documents }));
