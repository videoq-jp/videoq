// Writes each public page's body into its first HTML response. The Worker rewrites
// the head (title, canonical, hreflang, robots) on the way out, from one source.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { isStaticPublicDocument, publicDocumentTemplate } from './public-document.mjs';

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

await build({
  configFile: false, root: web, publicDir: false, logLevel: 'error',
  resolve: { alias: [{ find: '@', replacement: resolve(web, 'src') }] },
  ssr: { noExternal: true },
  build: { ssr: 'src/entry-public-document.tsx', outDir: resolve(bundle, 'public'), emptyOutDir: true, minify: false },
});
const { renderPublicDocument, publicDocumentMetadata } = await import(pathToFileURL(resolve(bundle, 'public/entry-public-document.js')).href);

const publicBuild = await build({
  configFile: false, root: web, publicDir: false, logLevel: 'error',
  build: { outDir: dist, emptyOutDir: false, minify: true,
    rollupOptions: { input: { public: resolve(web, 'src/public-document.ts'), pricing: resolve(web, 'src/styles/pricing.css') } } },
});
const publicOutput = (Array.isArray(publicBuild) ? publicBuild : [publicBuild]).flatMap(result => result.output);
const publicEntry = publicOutput.find(item => item.type === 'chunk' && item.isEntry);
if (!publicEntry) throw new Error('Missing public document enhancement');
const publicStyles = publicOutput.filter(item => item.type === 'asset' && item.fileName.endsWith('.css'));
if (publicStyles.length !== 1) throw new Error('Expected a dedicated pricing stylesheet');
const graphPath = resolve(web, 'node_modules/.cache/videoq-javascript-graph.json');
const graph = JSON.parse(await readFile(graphPath, 'utf8'));
graph.chunks.push(...publicOutput.filter(item => item.type === 'chunk').map(chunk => ({
  file: chunk.fileName, imports: chunk.imports, dynamicImports: chunk.dynamicImports,
  modules: Object.keys(chunk.modules).map(id => id.replace(web + '/', '')),
})));
await writeFile(graphPath, JSON.stringify(graph, null, 2));

const template = await readFile(resolve(dist, 'index.html'), 'utf8');
if (!template.includes(ROOT)) throw new Error('Client build has no empty root element');
// Application routes keep the empty document; only they may start from nothing.
await rename(resolve(dist, 'index.html'), resolve(dist, 'app-shell.html'));

const pageFile = url => url.endsWith('/') ? `${url}index.html` : `${url}.html`;
for (const path of publicPaths()) {
  for (const locale of ['ja', 'en']) {
    const url = localizedPath(path, locale);
    const staticDocument = isStaticPublicDocument(path);
    // Pricing's build-only fallback has native navigation and an explicit catalog
    // outage state; the live renderer replaces its complete body at request time.
    const body = staticDocument || path === '/pricing' ? await renderPublicDocument(path, locale) : await renderPage(url, locale);
    if (!/<h1[\s>]/.test(body)) throw new Error(`Prerendered ${url} has no heading`);
    // The CSP blocks inline scripts, so one here would break hydration in production.
    if (/<script(?![^>]*type="application\/ld\+json")/.test(body)) throw new Error(`Prerendered ${url} has an inline script`);
    const pageTemplate = staticDocument || path === '/pricing' ? publicDocumentTemplate(template, publicDocumentMetadata(path, locale)).replace('</body>', `<script type="module" src="/${publicEntry.fileName}"></script></body>`) : template;
    const styledTemplate = path === '/pricing'
      ? pageTemplate.replace('</head>', `${publicStyles.map(asset => `<link rel="stylesheet" href="/${asset.fileName}">`).join('')}</head>`) : pageTemplate;
    const html = styledTemplate.replace(ROOT, () => `<div id="root">${path === "/pricing" ? "<!--videoq:pricing-->" : ""}${body}${path === "/pricing" ? "<!--/videoq:pricing-->" : ""}</div>`).replace(/\s*<noscript>[\s\S]*?<\/noscript>/, '');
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
