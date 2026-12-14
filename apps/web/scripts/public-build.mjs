// Build steps for the public documents in prerender.mjs (issue #2010), kept apart so tests can run them.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { isStaticPublicDocument, prerenderDocument, publicDocumentTemplate } from './public-document.mjs';

/** The entry chunk of the public-document script build; the build fails without one. */
export function publicEntryChunk(output) {
  const entry = output.find(item => item.type === 'chunk' && item.isEntry);
  if (!entry) throw new Error('Missing public document script');
  return entry;
}

/** Flatten Vite's build result (one RollupOutput or an array of them) into its output items. */
export function buildOutput(result) {
  return (Array.isArray(result) ? result : [result]).flatMap(item => item.output);
}

/** The graph file the budget reads beside the client graph (see loadGraph). */
export function publicGraph(output, root) {
  return {
    schemaVersion: 1,
    chunks: output.filter(item => item.type === 'chunk').map(chunk => ({
      file: chunk.fileName, imports: chunk.imports, dynamicImports: chunk.dynamicImports,
      modules: Object.keys(chunk.modules).map(id => relative(root, id).replaceAll('\\', '/')),
    })),
  };
}

/** A static public document: no SPA entry or preloads, just the page and the one small script. */
export function staticDocumentHtml(template, metadata, entryFile, body) {
  const documentTemplate = publicDocumentTemplate(template, metadata)
    .replace('</body>', () => `<script type="module" src="/${entryFile}"></script></body>`);
  return prerenderDocument(documentTemplate, body);
}

/**
 * Builds the server renderer and the one browser script for the static public documents.
 * `build` is Vite's build and `load` imports a built module, so tests can inject both.
 */
export async function buildPublicDocuments({ build, load, web, dist, bundle }) {
  const alias = [{ find: '@', replacement: resolve(web, 'src') }];
  const outDir = resolve(bundle, 'public');
  await build({
    configFile: false, root: web, publicDir: false, logLevel: 'error',
    resolve: { alias }, ssr: { noExternal: true },
    build: { ssr: 'src/entry-public-document.tsx', outDir, emptyOutDir: true, minify: false },
  });
  const { renderPublicDocument, publicDocumentMetadata } = await load(resolve(outDir, 'entry-public-document.js'));

  const output = buildOutput(await build({
    configFile: false, root: web, publicDir: false, logLevel: 'error',
    resolve: { alias },
    build: { outDir: dist, emptyOutDir: false, minify: true, rolldownOptions: { input: { public: resolve(web, 'src/public-document.ts') } } },
  }));
  const entry = publicEntryChunk(output);
  const graphDirectory = resolve(web, 'node_modules/.cache');
  await mkdir(graphDirectory, { recursive: true });
  await writeFile(resolve(graphDirectory, 'videoq-javascript-graph-public.json'), JSON.stringify(publicGraph(output, web), null, 2));

  return {
    handles: isStaticPublicDocument,
    render: (path, locale) => renderPublicDocument(path, locale),
    async write(template, path, locale, page, body) {
      const file = resolve(dist, `.${page}`);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, staticDocumentHtml(template, publicDocumentMetadata(path, locale), entry.fileName, body));
    },
  };
}
