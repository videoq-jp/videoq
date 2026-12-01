import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

// Only public client output enters Static Assets. Renderer code/maps stay private.
const web = resolve(import.meta.dirname, '..');
const client = resolve(web, 'build/rsc/client');
const dist = resolve(web, 'dist');
await mkdir(dist, { recursive: true });
for (const entry of await readdir(client, { withFileTypes: true })) {
  if (entry.name.startsWith('.') || entry.name.endsWith('.map')) continue;
  await cp(resolve(client, entry.name), resolve(dist, entry.name), { recursive: true,
    filter: (source) => !source.endsWith('.map') });
}
const release = createHash('sha256');
async function fingerprint(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) await fingerprint(resolve(directory, entry.name), name + '/');
    else if (entry.name.endsWith('.js')) {
      release.update(name + '\0');
      release.update(await readFile(resolve(directory, entry.name)));
    }
  }
}
await fingerprint(resolve(web, 'build/rsc/server'));
for (const name of ['scripts/rsc-node-server.mjs', 'scripts/runtime-security.mjs', 'scripts/start-web.sh', 'public/_headers', 'nginx.conf']) {
  release.update(name + '\0');
  release.update(await readFile(resolve(web, name)));
}
release.update(await readFile(resolve(web, '../../package-lock.json')));
await writeFile(resolve(web, 'build/rsc/release.json'), JSON.stringify({ id: release.digest('hex') }) + '\n');

// Opt-in build-only retention. Inputs must be pinned artifacts, never live URLs.
// This runs before final Worker bundling: release acceptance must repeat the
// helper against the complete bridge/RSC/recovery distribution manifests.
if (process.env.VIDEOQ_RETENTION_CONFIG || process.env.VIDEOQ_RETENTION_CONFIG_SHA256) {
  const { retainFromConfig, installRetainedAssets } = await import('./retain-versioned-assets.mjs');
  const retained = await retainFromConfig(process.env.VIDEOQ_RETENTION_CONFIG, process.env.VIDEOQ_RETENTION_CONFIG_SHA256);
  await installRetainedAssets(dist, retained);
}
