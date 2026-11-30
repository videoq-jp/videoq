// Test-only fixed Vite/plugin-rsc pipeline. No app entry, API, bindings or server.
import { readFileSync } from 'node:fs';
import { stdin, stdout, argv } from 'node:process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { join } from 'node:path';

const [, , mode, output] = argv;
if (mode === 'prepare') {
  const { createBuilder } = await import('vite');
  const { default: rsc } = await import('@vitejs/plugin-rsc');
  const entries = {
    'virtual:access-encode': `export { renderToReadableStream } from '@vitejs/plugin-rsc/rsc';`,
    'virtual:access-decode': `export { createFromReadableStream } from '@vitejs/plugin-rsc/browser';`,
    'virtual:access-ssr': `export {};`,
  };
  const environment = name => ({ build: { outDir: join(output, name), minify: false,
    rollupOptions: { preserveEntrySignatures: 'strict', output: { entryFileNames: 'entry.mjs' } } } });
  const builder = await createBuilder({
    configFile: false, root: fileURLToPath(new URL('../../..', import.meta.url)),
    publicDir: false, cacheDir: join(output, 'cache'), logLevel: 'error',
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    plugins: [rsc({ serverHandler: false,
      entries: { rsc: 'virtual:access-encode', client: 'virtual:access-decode', ssr: 'virtual:access-ssr' } }), {
      name: 'access-metadata-fixture',
      resolveId(id) { if (id in entries) return '\0' + id; },
      load(id) { return entries[id.slice(1)]; },
    }],
    environments: { rsc: environment('rsc'), client: environment('client'), ssr: environment('ssr') },
  });
  await builder.buildApp();
} else if (mode === 'encode') {
  const { renderToReadableStream } = await import(pathToFileURL(join(output, 'rsc/entry.mjs')).href);
  const stream = renderToReadableStream(JSON.parse(readFileSync(stdin.fd, 'utf8')));
  for await (const bytes of stream) stdout.write(bytes);
} else if (mode === 'decode') {
  const { createFromReadableStream } = await import(pathToFileURL(join(output, 'client/entry.mjs')).href);
  const bytes = new Uint8Array(readFileSync(stdin.fd));
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(bytes.slice(0, 11)); controller.enqueue(bytes.slice(11)); controller.close();
  } });
  stdout.write(JSON.stringify(await createFromReadableStream(stream)));
} else throw new Error('Unknown access fixture mode');
