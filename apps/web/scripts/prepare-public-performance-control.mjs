// Creates a disposable worktree. Existing paths are never overwritten.
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile, symlink, access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const index = process.argv.indexOf('--directory');
if (index < 0) throw new Error('--directory /absolute/scratch/path required');
const target = resolve(process.argv[index + 1]);
try { await access(target); throw new Error('Control directory already exists'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const root = resolve(import.meta.dirname, '../../..');
const revision = execFileSync('git', ['rev-parse', 'dd9982fd^{commit}'], { cwd: root, encoding: 'utf8' }).trim();
execFileSync('git', ['worktree', 'add', '--detach', target, revision], { cwd: root, stdio: 'inherit' });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
if (hash(await readFile(resolve(root, 'package-lock.json'))) !== hash(await readFile(resolve(target, 'package-lock.json')))) throw new Error('Control dependency lock differs');
await symlink(resolve(root, 'node_modules'), resolve(target, 'node_modules'), 'dir');
const modules = resolve(target, 'apps/web/node_modules');
await mkdir(modules);
for (const entry of await readdir(resolve(root, 'apps/web/node_modules'))) {
  if (!entry.startsWith('.')) await symlink(resolve(root, 'apps/web/node_modules', entry), resolve(modules, entry));
}
const hook = 'apps/web/src/lib/useMeasuredPageReady.ts';
await writeFile(resolve(target, hook), await readFile(resolve(root, hook)));
for (const [page, label] of [['LandingPage', 'landing'], ['GuideIndexPage', 'guide'], ['LegalPage', 'legal']]) {
  const path = resolve(target, `apps/web/src/pages/${page}.tsx`);
  let source = await readFile(path, 'utf8');
  const position = source.indexOf('\n', source.indexOf('export default function '));
  source = source.slice(0, position + 1) + `  useMeasuredPageReady('${label}');\n` + source.slice(position + 1);
  await writeFile(path, "import { useMeasuredPageReady } from '@/lib/useMeasuredPageReady';\n" + source);
}
const pricing = resolve(target, 'apps/web/src/pages/PricingPage.tsx');
await writeFile(pricing, "import { useMeasuredPageReady } from '@/lib/useMeasuredPageReady';\n" + (await readFile(pricing, 'utf8')).replace('  const loadError =', "  useMeasuredPageReady('pricing', !catalog.isLoading && !awaitingAccount);\n  const loadError ="));
execFileSync(process.execPath, [resolve(root, 'apps/web/node_modules/vite/bin/vite.js'), 'build'], { cwd: resolve(target, 'apps/web'), stdio: 'inherit' });
execFileSync(process.execPath, ['scripts/prerender.mjs'], { cwd: resolve(target, 'apps/web'), stdio: 'inherit' });
console.log({ controlRevision: revision, controlDist: resolve(target, 'apps/web/dist') });
