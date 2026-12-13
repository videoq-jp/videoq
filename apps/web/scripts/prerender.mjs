// Writes each public page's body into its first HTML response. The Worker rewrites
// the head (title, canonical, hreflang, robots) on the way out, from one source.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

if (process.env.VITE_DEPLOYMENT_EDITION === 'onprem') process.exit(0);

const web = resolve(import.meta.dirname, '..');
const dist = resolve(web, 'dist');
const bundle = resolve(web, 'node_modules/.cache/videoq-prerender');
const ROOT = '<div id="root"></div>';

await build({
  configFile: false,
  root: web,
  publicDir: false,
  logLevel: 'error',
  resolve: { alias: [{ find: '@', replacement: resolve(web, 'src') }] },
  ssr: { noExternal: true },
  build: { ssr: 'src/entry-prerender.tsx', outDir: bundle, emptyOutDir: true, minify: false },
});
const { buildSitemap, localizedPath, publicPaths, renderPage } = await import(pathToFileURL(resolve(bundle, 'entry-prerender.js')).href);

const template = await readFile(resolve(dist, 'index.html'), 'utf8');
if (!template.includes(ROOT)) throw new Error('Client build has no empty root element');
// Application routes keep the empty document; only they may start from nothing.
await rename(resolve(dist, 'index.html'), resolve(dist, 'app-shell.html'));

// Japanese is bundled with the entry; English is its own chunk, fetched only after
// the entry runs. Preloading it from the English pages' HTML removes that serial
// round trip before hydration.
const graph = JSON.parse(await readFile(resolve(web, 'node_modules/.cache/videoq-javascript-graph.json'), 'utf8'));
const englishChunks = graph.chunks.filter(chunk => chunk.modules.includes('src/i18n/locales/en/translation.json'));
if (englishChunks.length !== 1) throw new Error(`Expected one English translation chunk, got ${englishChunks.length}`);
const englishPreload = `<link rel="modulepreload" crossorigin href="/${englishChunks[0].file}">`;

const pageFile = url => url.endsWith('/') ? `${url}index.html` : `${url}.html`;
for (const path of publicPaths()) {
  for (const locale of ['ja', 'en']) {
    const url = localizedPath(path, locale);
    const body = await renderPage(url, locale);
    if (!/<h1[\s>]/.test(body)) throw new Error(`Prerendered ${url} has no heading`);
    // The CSP blocks inline scripts, so one here would break hydration in production.
    if (/<script(?![^>]*type="application\/ld\+json")/.test(body)) throw new Error(`Prerendered ${url} has an inline script`);
    let html = template.replace(ROOT, () => `<div id="root">${body}</div>`).replace(/\s*<noscript>[\s\S]*?<\/noscript>/, '');
    if (locale === 'en') {
      html = html.replace('</head>', () => `  ${englishPreload}\n  </head>`);
      if (!html.includes(englishPreload)) throw new Error(`Prerendered ${url} lost its translation preload`);
    }
    const file = resolve(dist, `.${pageFile(url)}`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, html);
  }
}
await writeFile(resolve(dist, 'sitemap.xml'), buildSitemap());
// Only Vite's fingerprinted assets are immutable. Keep the shared security
// source single-rule: the Worker and on-prem nginx also parse that source.
const headers = await readFile(resolve(web, 'public/_headers'), 'utf8');
await writeFile(resolve(dist, '_headers'), `${headers.trimEnd()}\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`);
await rm(bundle, { recursive: true, force: true });
// React's stream and tRPC clients may hold handles that would delay a build exit.
process.exit(0);
