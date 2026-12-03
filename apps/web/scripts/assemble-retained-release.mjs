// Trusted, build-only producer. No credentials, network fetch or deployment API.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, writeFile, cp } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { retainAssets, installRetainedAssets } from './retain-versioned-assets.mjs';
import { CURRENT_CUSTODY, currentInput, verifyCurrentCoverage } from './current-web-retention.mjs';

export const PROFILES = Object.freeze({
  'bridge-spa': { entry: 'apps/web/worker/retained-spa.ts', bundle: 'retained-spa.js' },
  rsc: { entry: 'apps/web/worker/rsc.ts', bundle: 'rsc.js' },
  'recovery-spa': { entry: 'apps/web/worker/retained-spa.ts', bundle: 'retained-spa.js' },
});
export const LEGACY_ARCHIVE_SHA256 = 'eca1f8cd5e000fe499c2ee2662d939a5a1088d7f13400dd51019f9deff3224d9';
export const LEGACY_CUSTODY = Object.freeze({ repository: 'videoq-jp/videoq',
  source: 'e96be76d4c74de0d596d127140b2715a8a479b66', workflow: '.github/workflows/rsc-retained-build.yml',
  workflowSha: '4644d769fbcd4758e93b0f70d327c2ed2cd9a65f', run: '46450083959', artifact: '15393492524',
  archiveSha256: '691fcb8eb00d7ca993af5cae387b30a553b9f4232d654586b1e6a9687c7c2e6d',
  innerArchiveSha256: LEGACY_ARCHIVE_SHA256 });
export const LOCK_SHA256 = '31d5976961bb36688a12fa264b095a3d88cfc81e4c8dc41919e5b46de74778db';
const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const fail = reason => { throw Error(`Retained release: ${reason}`); };
const MAX_PROFILE = 64 * 1024 * 1024, MAX_SET = 192 * 1024 * 1024;
const HASH_ASSET = /^assets\/[A-Za-z0-9_][A-Za-z0-9_.-]*-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|ttf|otf|png|jpe?g|gif|svg|webp|avif|ico)$/;
function safe(name) {
  if (typeof name !== 'string' || !name || isAbsolute(name) || /[\\%:]/.test(name) || [...name].some(char => char.charCodeAt(0) < 32) || name.split('/').some(part => !part || part === '.' || part === '..')) fail('unsafe path');
  return name;
}
const within = (root, path) => {
  const name = relative(resolve(root), resolve(path));
  return name !== '..' && !name.startsWith('../') && !isAbsolute(name);
};
async function regular(file) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try { if (!(await handle.stat()).isFile()) fail('non-regular file'); return await handle.readFile(); }
  finally { await handle.close(); }
}
async function rejectLinkedParents(file) {
  let path = resolve(file);
  for (;;) {
    if ((await lstat(path)).isSymbolicLink()) fail('symlink path');
    const parent = dirname(path); if (parent === path) return; path = parent;
  }
}
export async function inventory(root) {
  await rejectLinkedParents(root);
  const files = [];
  async function walk(dir, prefix = '') {
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      const name = safe(prefix + entry.name), file = join(dir, entry.name);
      if (entry.isDirectory()) await walk(file, name + '/');
      else {
        if (!entry.isFile() || entry.isSymbolicLink()) fail('non-regular artifact entry');
        const bytes = await regular(file); files.push({ path: name, bytes: bytes.length, sha256: sha(bytes) });
      }
    }
  }
  await walk(root); return files;
}
export async function verifyInventory(root, files) {
  if (!Array.isArray(files) || !files.length) fail('empty inventory');
  const names = new Set(); let bytes = 0;
  for (const entry of files) {
    safe(entry.path);
    if (names.has(entry.path) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !/^[a-f0-9]{64}$/.test(entry.sha256)) fail('invalid inventory');
    names.add(entry.path); bytes += entry.bytes;
    if (bytes > MAX_PROFILE) fail('profile exceeds 64MiB');
  }
  const actual = await inventory(root);
  const sorted = values => [...values].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  if (JSON.stringify(sorted(actual)) !== JSON.stringify(sorted(files))) fail('inventory bytes/hash/entries mismatch');
  return bytes;
}
function assertLineage(lineage) {
  if (!/^[a-f0-9]{40}$/.test(lineage?.source ?? '') || !/^[a-f0-9]{40}$/.test(lineage.tree ?? '') ||
      lineage.lockSha256 !== LOCK_SHA256 || lineage.node !== 'v26.14.0' || lineage.npm !== '12.2.3' || lineage.wrangler !== '4.169.1') fail('untrusted source/toolchain lineage');
  const ci = lineage.ci;
  if (ci && (ci.repository !== 'videoq-jp/videoq' || !/^[1-9][0-9]*$/.test(ci.run ?? '') || !/^[1-9][0-9]*$/.test(ci.attempt ?? '') ||
      !/^[a-f0-9]{40}$/.test(ci.workflowSha ?? '') || !['.github/workflows/rsc-retained-build.yml', '.github/workflows/cd.yml'].includes(ci.workflow))) fail('invalid CI provenance');
}

// Assembly is deterministic for pinned input bytes. It neither trusts an
// artifact-controlled entry nor claims a rebuild is byte-identical to another CI.
export async function assembleRelease({ inputs, output, lineage, retention }) {
  assertLineage(lineage);
  if (JSON.stringify(retention.currentCustody) !== JSON.stringify(CURRENT_CUSTODY)) fail('expected current production custody required');
  if (lineage.ci && JSON.stringify(retention.custody) !== JSON.stringify(LEGACY_CUSTODY)) fail('expected pinned input custody required');
  if (Object.keys(inputs).sort().join(',') !== Object.keys(PROFILES).sort().join(',')) fail('three explicit profiles required');
  if (retention.archiveSha256 !== LEGACY_ARCHIVE_SHA256 || !/^[a-f0-9]{64}$/.test(retention.manifestSha256 ?? '') || !/^[a-f0-9]{64}$/.test(retention.contractSha256 ?? '')) fail('untrusted retention input');
  await rejectLinkedParents(dirname(resolve(output)));
  const verified = [];
  for (const [profile, expected] of Object.entries(PROFILES)) {
    const input = inputs[profile];
    if (within(input.root, output) || within(output, input.root) || within(output, input.manifest)) fail('output overlaps immutable input');
    await rejectLinkedParents(input.manifest);
    const manifestBytes = await regular(input.manifest);
    if (sha(manifestBytes) !== input.manifestSha256) fail('input manifest digest mismatch');
    const manifest = JSON.parse(manifestBytes);
    if (manifest.profile !== profile || manifest.source !== lineage.source || manifest.tree !== lineage.tree ||
        manifest.entry !== expected.entry || manifest.bundle !== expected.bundle || manifest.lockSha256 !== lineage.lockSha256) fail('profile/entry/source mismatch');
    await verifyInventory(input.root, manifest.files);
    if (!manifest.files.some(file => file.path === `web/worker/${expected.bundle}`) ||
        manifest.files.some(file => !file.path.startsWith('web/worker/') && !file.path.startsWith('web/assets/')) ||
        !manifest.files.some(file => file.path === 'web/assets/app-shell.html')) fail('invalid distribution layout');
    for (const file of manifest.files) if (file.path.startsWith('web/assets/') && (/\.map$/.test(file.path) || /(?:^|\/)server(?:\/|\.)/.test(file.path))) fail('private asset exposure');
    verified.push({ profile, input, manifest });
  }
  // Do not create or overwrite any output until all inputs have been validated.
  await mkdir(output, { mode: 0o700 });
  const releases = [];
  for (const { profile, input, manifest } of verified) {
    const dir = join(output, profile);
    await mkdir(dir, { mode: 0o700 });
    for (const file of manifest.files) {
      const bytes = await regular(join(input.root, file.path));
      if (sha(bytes) !== file.sha256 || bytes.length !== file.bytes) fail('input changed during assembly');
      const destination = join(dir, safe(file.path));
      await mkdir(dirname(destination), { recursive: true, mode: 0o700 });
      await writeFile(destination, bytes, { flag: 'wx', mode: 0o600 });
    }
    const release = { schema: 1, kind: 'retained-web-release', profile, entry: manifest.entry, bundle: manifest.bundle,
      lineage, retention, inputManifestSha256: input.manifestSha256, commands: manifest.commands, files: manifest.files };
    const bytes = json(release);
    const size = manifest.files.reduce((sum, file) => sum + file.bytes, bytes.length);
    if (size > MAX_PROFILE) fail('profile exceeds 64MiB including manifest');
    await writeFile(join(dir, 'release-manifest.json'), bytes, { flag: 'wx', mode: 0o600 });
    releases.push({ profile, manifestSha256: sha(bytes), bytes: size });
  }
  const totalBytes = releases.reduce((sum, release) => sum + release.bytes, 0);
  if (totalBytes > MAX_SET) fail('release set exceeds 192MiB');
  const report = { schema: 1, kind: 'retained-web-release-set', lineage, releases, totalBytes,
    retentionDays: 7, limits: { profileBytes: MAX_PROFILE, totalBytes: MAX_SET },
    acceptance: 'local/CI provenance only; independent profile and skew acceptance required; no live retention guarantee' };
  await writeFile(join(output, 'release-set.json'), json(report), { flag: 'wx', mode: 0o600 });
  return report;
}

export async function produce(root, output, archive, expectedSource, currentArchive) {
  if (!currentArchive) fail('source-pinned current production custody required');
  root = resolve(root); output = resolve(output); archive = resolve(archive); currentArchive = resolve(currentArchive);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const source = git('rev-parse', 'HEAD'), tree = git('rev-parse', 'HEAD^{tree}');
  if (source !== expectedSource || git('status', '--porcelain', '--untracked-files=no')) fail('expected clean source required');
  if (!within(root, output) || !['.retained-producer', '.rsc-acceptance-local'].includes(relative(root, output).split('/')[0])) fail('dedicated output must be inside checkout evidence/producer area');
  if (sha(await regular(join(root, 'package-lock.json'))) !== LOCK_SHA256) fail('lock digest changed');
  const configBytes = await regular(join(root, 'apps/web/wrangler.jsonc'));
  const parsed = ts.parseConfigFileTextToJson('wrangler.jsonc', configBytes.toString('utf8'));
  const config = parsed.config;
  if (parsed.error || !config || config.build || config.env?.production?.build || config.containers ||
      config.env?.production?.containers || config.main !== 'worker/rsc.ts' || config.assets?.not_found_handling !== 'none') fail('unreviewed build hook/entry/assets configuration');
  const npm = execFileSync('npm', ['--version'], { cwd: root, encoding: 'utf8' }).trim();
  const wrangler = JSON.parse(await regular(join(root, 'apps/web/node_modules/wrangler/package.json'))).version;
  const lineage = { source, tree, lockSha256: LOCK_SHA256, configSha256: sha(configBytes), node: process.version, npm, wrangler,
    ci: process.env.GITHUB_RUN_ID ? { repository: process.env.GITHUB_REPOSITORY, run: process.env.GITHUB_RUN_ID,
      attempt: process.env.GITHUB_RUN_ATTEMPT, workflow: process.env.GITHUB_WORKFLOW_REF?.match(/\/(\.github\/workflows\/(?:rsc-retained-build|cd)\.yml)@/)?.[1], workflowSha: process.env.GITHUB_WORKFLOW_SHA } : null };
  assertLineage(lineage);
  if ((lineage.ci || process.env.VIDEOQ_RETENTION_CUSTODY) && process.env.VIDEOQ_RETENTION_CUSTODY !== LEGACY_CUSTODY.artifact) fail('expected pinned input custody required');
  if (sha(await regular(archive)) !== LEGACY_ARCHIVE_SHA256) fail('legacy archive digest mismatch');
  await rejectLinkedParents(dirname(output));
  await mkdir(output, { mode: 0o700 });
  const work = join(output, 'inputs'); await mkdir(work, { mode: 0o700 });
  const old = join(work, 'legacy'); await mkdir(old, { mode: 0o700 });
  // The complete ZIP digest is source-pinned before extraction. No arbitrary
  // archive or network URL can enter this path, and traversal/symlinks are refused.
  execFileSync('python3', ['-c', 'import zipfile,sys,pathlib,stat\nz=zipfile.ZipFile(sys.argv[1]);root=pathlib.Path(sys.argv[2])\nfor i in z.infolist():\n p=pathlib.PurePosixPath(i.filename)\n if p.is_absolute() or ".." in p.parts or "\\\\" in i.filename or stat.S_ISLNK(i.external_attr>>16): raise ValueError("unsafe ZIP entry")\nz.extractall(root)', archive, old]);
  const legacyManifestFile = join(work, 'legacy-manifest.json');
  const legacyManifestBytes = json(REVIEWED.legacyManifest);
  await writeFile(legacyManifestFile, legacyManifestBytes, { flag: 'wx', mode: 0o600 });
  await verifyInventory(old, REVIEWED.legacyManifest.files);
  const current = join(work, 'current'); await mkdir(current, { mode: 0o700 });
  const dist = join(root, 'apps/web/dist');
  await inventory(dist); // Refuse symlinks/special files before copying.
  await cp(dist, join(current, 'assets'), { recursive: true, errorOnExist: true });
  const currentFiles = await inventory(current);
  const currentManifestFile = join(work, 'current-manifest.json');
  const currentManifestBytes = json({ schema: 1, source, files: currentFiles });
  await writeFile(currentManifestFile, currentManifestBytes, { flag: 'wx', mode: 0o600 });
  const assets = currentFiles.filter(file => file.path.startsWith('assets/') && HASH_ASSET.test(file.path.slice(7))).map(file => file.path.slice(7));
  const reviewed = selected => {
    const data = structuredClone(REVIEWED.contracts);
    for (const key of ['preloadHelpers', 'preloadTables', 'nonAssetCallbacks']) data[key] = data[key].filter(item => selected.includes(item.file));
    data.symbolicImports = Object.fromEntries(Object.entries(data.symbolicImports).filter(([file]) => selected.includes(file)));
    return data;
  };
  const deployed = await currentInput(currentArchive, join(work, 'current-deployed'));
  const retained = await retainAssets({ schema: 1, output: join(work, 'union'), artifacts: [
    { ...REVIEWED.legacy, root: old, manifest: legacyManifestFile, manifestSha256: sha(legacyManifestBytes), archive },
    deployed,
    { ...reviewed(assets), root: current, manifest: currentManifestFile, manifestSha256: sha(currentManifestBytes),
      source, provenance: 'local-production-bundle', publicPrefix: 'assets', assets },
  ] });
  const inputs = {}, commands = {};
  // Clean subprocess environment: no ambient Cloudflare/GitHub credentials,
  // .env, remote binding, upload, publish, dispatch or custom build hook.
  const env = { PATH: process.env.PATH, CI: 'true', WRANGLER_SEND_METRICS: 'false',
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false', XDG_CONFIG_HOME: join(work, 'config'), XDG_CACHE_HOME: join(work, 'cache'),
    WRANGLER_LOG_PATH: join(work, 'wrangler.log'), TMPDIR: process.env.TMPDIR ?? '/tmp' };
  for (const [profile, definition] of Object.entries(PROFILES)) {
    const raw = join(work, profile), assetsDir = join(raw, 'web/assets');
    await mkdir(join(raw, 'web'), { recursive: true, mode: 0o700 });
    await cp(dist, assetsDir, { recursive: true, errorOnExist: true });
    await installRetainedAssets(assetsDir, retained);
    await verifyCurrentCoverage(assetsDir);
    const command = ['apps/web/node_modules/wrangler/bin/wrangler.js', 'deploy', definition.entry,
      '--config', 'apps/web/wrangler.jsonc', '--env', 'production', '--dry-run', '--outdir', join(raw, 'web/worker'),
      '--assets', assetsDir, '--env-file', '/dev/null', '--no-autoconfig',
      ...(profile === 'rsc' ? [] : ['--define', `VIDEOQ_SPA_PROFILE:${JSON.stringify(profile)}`])];
    execFileSync(process.execPath, command, { cwd: root, env, stdio: 'inherit' });
    commands[profile] = ['node', ...command.map(arg => arg.replaceAll(output, '$OUTPUT'))];
    const manifest = { schema: 1, profile, source, tree, lockSha256: LOCK_SHA256, ...definition, commands: { build: ['npm', 'run', 'build', '--workspace', '@videoq/web'], bundle: commands[profile] }, files: await inventory(raw) };
    const bytes = json(manifest), manifestPath = join(work, profile + '-manifest.json');
    await writeFile(manifestPath, bytes, { flag: 'wx', mode: 0o600 });
    inputs[profile] = { root: raw, manifest: manifestPath, manifestSha256: sha(bytes) };
  }
  const retention = { archiveSha256: LEGACY_ARCHIVE_SHA256, manifestSha256: retained.manifestSha256, contractSha256: retained.contractSha256,
    currentCustody: CURRENT_CUSTODY,
    custody: process.env.VIDEOQ_RETENTION_CUSTODY ? LEGACY_CUSTODY : null };
  const first = await assembleRelease({ inputs, output: join(output, 'release'), lineage, retention });
  await assembleRelease({ inputs, output: join(output, 'repeated-release'), lineage, retention });
  if (JSON.stringify(await inventory(join(output, 'release'))) !== JSON.stringify(await inventory(join(output, 'repeated-release')))) fail('non-reproducible assembly');
  return first;
}

// Source-reviewed finite Vite/React Router contracts and complete legacy ZIP
// manifest. These are data attestations, never an executable name allowlist.
// Unknown generated dataflow stops in retainAssets; do not append exceptions.
export const REVIEWED = {
  "legacyManifest": {
    "schema": 1,
    "repository": "videoq-jp/videoq",
    "source": "c927c956465c72c22e1addf075e5cb36bdae49c3",
    "workflow": ".github/workflows/cd.yml",
    "run": 46400360498,
    "artifact": 15368119718,
    "archiveSha256": "eca1f8cd5e000fe499c2ee2662d939a5a1088d7f13400dd51019f9deff3224d9",
    "files": [
      {
        "path": "web/assets/_headers",
        "bytes": 2058,
        "sha256": "4957afbf838b69b42dcea1be1011f638cd406c39cd2d673043e7195e5e430765"
      },
      {
        "path": "web/assets/app-shell.html",
        "bytes": 4810,
        "sha256": "b42826c74b478cf7d43e32ca7dc7fcc8117f78b7ed562b3df84ceebc9767050f"
      },
      {
        "path": "web/assets/apple-touch-icon.png",
        "bytes": 4006,
        "sha256": "29d5f74e9f735f61d57cfb82fe91072f481e6199bf10d4d325939eaebd9606f3"
      },
      {
        "path": "web/assets/assets/AdminPage-D6RDgJZt.js",
        "bytes": 20202,
        "sha256": "f39b44d315812b44629d394d0f668aa483546628231110651402064a14fd7e95"
      },
      {
        "path": "web/assets/assets/AuthPageIntro-Dc9r4edW.js",
        "bytes": 448,
        "sha256": "61a2a64cb53cbfc9c0dc49ce45a4876aeba9962b5173abc583b52aa26b192674"
      },
      {
        "path": "web/assets/assets/ConsentPage-DCDuoU2b.js",
        "bytes": 2443,
        "sha256": "ff067c9771c68004f14135bec6ebf7358c2d9cbe4d3b4ac69635ebd840c8924f"
      },
      {
        "path": "web/assets/assets/CourseInvitationPage-BQGAxF5y.js",
        "bytes": 4403,
        "sha256": "6d49c38f94a8da62d336b422ef47de83c21ace1905affec9c73c35ff2d817fec"
      },
      {
        "path": "web/assets/assets/CourseSharingNotice-D_L_D3ep.js",
        "bytes": 370,
        "sha256": "5bd8e3ad329c21b6010d7d765dff306c77f3c3d7089c61744017bd342a04c900"
      },
      {
        "path": "web/assets/assets/EmailChangeConfirmPage-CVNwgx_c.js",
        "bytes": 2331,
        "sha256": "41a45d1107c50d77278e7c59a934ee61f758d4d7e9f62c7b22ba820316fa347e"
      },
      {
        "path": "web/assets/assets/ErrorMessage-BbxdQ4PH.js",
        "bytes": 291,
        "sha256": "943dbbec83b786148ecc13de53a0a2e93551e04794241dc56daf97b840eb07ac"
      },
      {
        "path": "web/assets/assets/FormField-CIZFQ6B9.js",
        "bytes": 1424,
        "sha256": "41aa6fd361a92d56f572b63d04c1027b20024fe1ba49a980422df96753702ce6"
      },
      {
        "path": "web/assets/assets/GuideIndexPage-DW6XHDoM.js",
        "bytes": 1013,
        "sha256": "c0acf57a4b6bdb541bee7ffbf20cd1c1eab0e42411415489d265126f9d8f6b80"
      },
      {
        "path": "web/assets/assets/GuidePage-hggJVG-3.js",
        "bytes": 33481,
        "sha256": "7bf140aecf33543444b4114e4b3d0bbdca2806f8863316d3e5cf15b484765552"
      },
      {
        "path": "web/assets/assets/HomeDashboard-Dhtuzozh.js",
        "bytes": 1204,
        "sha256": "a9eca678eaf5cc2bb43313d4af8308db73bcae3be15f81b4e0ef33a739b127af"
      },
      {
        "path": "web/assets/assets/InlineSpinner-iZLL__OA.js",
        "bytes": 456,
        "sha256": "95b3f401ea2ce3ffbda22e6398b13100c0ffe2e5d47610173196a416bc738624"
      },
      {
        "path": "web/assets/assets/KaTeX_AMS-Regular-BQhdFMY1.woff2",
        "bytes": 28076,
        "sha256": "0cdd387c9590a1a9f9794560022dbb59654a7d86f187aa0c81495ad42d3a7308"
      },
      {
        "path": "web/assets/assets/KaTeX_AMS-Regular-DMm9YOAa.woff",
        "bytes": 33516,
        "sha256": "30da91e84c893f875e252689faebdc590b2871145e8adc7f9a9d4dbd8ce0b251"
      },
      {
        "path": "web/assets/assets/KaTeX_AMS-Regular-DRggAlZN.ttf",
        "bytes": 63632,
        "sha256": "68534840bcfdd2bffb6f0e8deb48684dd01e7f04ea2813267577afb906de1d13"
      },
      {
        "path": "web/assets/assets/KaTeX_Caligraphic-Bold-ATXxdsX0.ttf",
        "bytes": 12368,
        "sha256": "07d8e303ce4fc12b4bb54f1004170dd190a1f3db45d400fe68060df3e0897268"
      },
      {
        "path": "web/assets/assets/KaTeX_Caligraphic-Bold-BEiXGLvX.woff",
        "bytes": 7716,
        "sha256": "1ae6bd7475590e97e7f145a89e09ccde322f7a6bc0b91607b1c8b8ee28290fed"
      },
      {
        "path": "web/assets/assets/KaTeX_Caligraphic-Bold-Dq_IR9rO.woff2",
        "bytes": 6912,
        "sha256": "de7701e42cf1f4cf0b766c03fb27977207eee2f4fd5d76fa82188406da43ea4c"
      },
      {
        "path": "web/assets/assets/KaTeX_Caligraphic-Regular-CTRA-rTL.woff",
        "bytes": 7656,
        "sha256": "3398dd02302557a793f2863f88e02d96ce10df2abffa07c8e9fa90775116e65c"
      },
      {
        "path": "web/assets/assets/KaTeX_Caligraphic-Regular-Di6jR-x-.woff2",
        "bytes": 6908,
        "sha256": "5d53e70ad607c2352162dec9e0923fb54ecdafaccbf604cd8dcf7d00facb989b"
      },
      {
        "path": "web/assets/assets/KaTeX_Caligraphic-Regular-wX97UBjC.ttf",
        "bytes": 12344,
        "sha256": "ed0b74372feefcbb9c0666b2e210da37b7e49fa7fbbf3eeb11db5f693dacfbb7"
      },
      {
        "path": "web/assets/assets/KaTeX_Fraktur-Bold-BdnERNNW.ttf",
        "bytes": 19584,
        "sha256": "9163df9c7122432e6495b4229fa9071cf9ae86a758ae5efc4924ec2e1a6dbce1"
      },
      {
        "path": "web/assets/assets/KaTeX_Fraktur-Bold-BsDP51OF.woff",
        "bytes": 13296,
        "sha256": "9be7ceb88004ab8ad124082246fbfcca4091e36385d4ec6ed1df67375dad50fb"
      },
      {
        "path": "web/assets/assets/KaTeX_Fraktur-Bold-CL6g_b3V.woff2",
        "bytes": 11348,
        "sha256": "74444efd593c005e3f4573b44524704c0af0a937fe911cca9e94068d0d140d3f"
      },
      {
        "path": "web/assets/assets/KaTeX_Fraktur-Regular-CB_wures.ttf",
        "bytes": 19572,
        "sha256": "1e6f9579e90e2cac37f8f60a597c436e075c114385652b7cbeb0dec0421291b3"
      },
      {
        "path": "web/assets/assets/KaTeX_Fraktur-Regular-CTYiF6lA.woff2",
        "bytes": 11316,
        "sha256": "51814d270d06ff0255dba0799994fa4d8c84d11f09951d47595f4abb1f3602dc"
      },
      {
        "path": "web/assets/assets/KaTeX_Fraktur-Regular-Dxdc4cR9.woff",
        "bytes": 13208,
        "sha256": "5e28753be717dac97f559f49bc10be9cf3c124ddcabda6659d11cb68febc6463"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Bold-Cx986IdX.woff2",
        "bytes": 25324,
        "sha256": "0f60d1b897938ec918c8ce073092411baf9438f6739465693ff18b0f9d20b021"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Bold-Jm3AIy58.woff",
        "bytes": 29912,
        "sha256": "c76c5d696297d51b9cb1639c7da4334f0e7dec81b42b11213b5e25ef671bb822"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Bold-waoOVXN0.ttf",
        "bytes": 51336,
        "sha256": "138ac28d1663b3037e9c5f52371fa5c63d8324f4a38d22cd573e6ea3a3fd0cf8"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-BoldItalic-DxDJ3AOS.woff2",
        "bytes": 16780,
        "sha256": "99cd42a3c072d918f2f44984a807cf7aa16e13545fd0875fc07c6c65f99e715b"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-BoldItalic-DzxPMmG6.ttf",
        "bytes": 32968,
        "sha256": "70ee1f64a20f2048c21940ef46d0144fd215baa953ca69afd1e31e98544f708f"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-BoldItalic-SpSLRI95.woff",
        "bytes": 19412,
        "sha256": "a6f7ec0d846ac7ad975adb8959c37ed49b94acbc4ae436db9ce9e20287e4a64c"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Italic-3WenGoN9.ttf",
        "bytes": 33580,
        "sha256": "0d85ae7cc30f23790a7f1a58c4a112fdca8aae769b6ba11429af1d98b1b6cb3a"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Italic-BMLOBm91.woff",
        "bytes": 19676,
        "sha256": "f1d6ef86f3b11a528bd5185199bd2443ecb2b0dead96d88674b5a2c12be24bdf"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Italic-NWA7e6Wa.woff2",
        "bytes": 16988,
        "sha256": "97479ca6cce906abc961ecac96faa5f9ca2e61b8e7670d475826bcdee9a7c267"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Regular-B22Nviop.woff2",
        "bytes": 26272,
        "sha256": "c2342cd8b869e01752a9321dc17213fc40d4d04c79688c1d43f2cf316abd7866"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Regular-Dr94JaBh.woff",
        "bytes": 30772,
        "sha256": "c6368d87e8a1a3a5d337623d83d8dc4b868f242a9ad476237d6f8d1e0f168cdc"
      },
      {
        "path": "web/assets/assets/KaTeX_Main-Regular-ypZvNtVU.ttf",
        "bytes": 53580,
        "sha256": "d0332f52868370fd83ae7fa46470f90c8f2eab2fcf12bc4f88080b340c95a830"
      },
      {
        "path": "web/assets/assets/KaTeX_Math-BoldItalic-B3XSjfu4.ttf",
        "bytes": 31196,
        "sha256": "f9377ab0271cda59af24bcffbd46a4d0c8a3572ffafdbb38de2ad5ea7b0d5ee5"
      },
      {
        "path": "web/assets/assets/KaTeX_Math-BoldItalic-CZnvNsCZ.woff2",
        "bytes": 16400,
        "sha256": "dc47344dbb6cb5b655c8460d561f4df5f501b90c804ad3c6cec65fe322351ab1"
      },
      {
        "path": "web/assets/assets/KaTeX_Math-BoldItalic-iY-2wyZ7.woff",
        "bytes": 18668,
        "sha256": "850c0af5c2238497febaf5e461d880bf458c341f42f4f330f1b1ab5698b1998e"
      },
      {
        "path": "web/assets/assets/KaTeX_Math-Italic-DA0__PXp.woff",
        "bytes": 18748,
        "sha256": "8a8d244581371912b8f3f5a23e2437cb2a59cd9bcaebb0346e722c05737a2571"
      },
      {
        "path": "web/assets/assets/KaTeX_Math-Italic-flOr_0UB.ttf",
        "bytes": 31308,
        "sha256": "08ce98e51b04d58945a301e639e02b6998af29fdfd61a7b8afdd07bbfc479d4a"
      },
      {
        "path": "web/assets/assets/KaTeX_Math-Italic-t53AETM-.woff2",
        "bytes": 16440,
        "sha256": "7af58c5ec8f132a2ddde9027c6d7814decce4d3b822a11192a42a20e2e973264"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Bold-CFMepnvq.ttf",
        "bytes": 24504,
        "sha256": "1ece03f79f95277d57dc7f6b435a74e1379b0d46104a8530286b60ff49369ea0"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Bold-D1sUS0GD.woff2",
        "bytes": 12216,
        "sha256": "e99ae51144bf1232efcc1bfe5add36262c6866b0faab24fa75740e1b98577a62"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Bold-DbIhKOiC.woff",
        "bytes": 14408,
        "sha256": "ece03cfd83e22c212cdef66feb8442d25a083beb988db3f1883f3f9738d750ba"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Italic-C3H0VqGB.woff2",
        "bytes": 12028,
        "sha256": "00b26ac825e2095056396e0553b8ac26d3f8ad158c3826e28b4c45b385c4714a"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Italic-DN2j7dab.woff",
        "bytes": 14112,
        "sha256": "91ee67500cc0129aa0ace3ac5c61ff1692102f0f31d02b69347fba35dcb75bf2"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Italic-YYjJ1zSn.ttf",
        "bytes": 22364,
        "sha256": "3931dd81faed86ba021bb2bbdc36f5bed9a38d6b4f4077aca59b265aa1b02083"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Regular-BNo7hRIc.ttf",
        "bytes": 19436,
        "sha256": "f36ea897e19f4a2e571d1e900e4e3710e438deb05a842486045ba0a3e616a4ad"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Regular-CS6fqUqJ.woff",
        "bytes": 12316,
        "sha256": "11e4dc8a6471ff6d6ee561d53d10fde8f7489e798257ff449c5d37c197435605"
      },
      {
        "path": "web/assets/assets/KaTeX_SansSerif-Regular-DDBCnlJ7.woff2",
        "bytes": 10344,
        "sha256": "68e8c73ef42afd3ccec58bf0fba302cce448938e7fc020a5e31f8a952eee1342"
      },
      {
        "path": "web/assets/assets/KaTeX_Script-Regular-C5JkGWo-.ttf",
        "bytes": 16648,
        "sha256": "1c67f068fea8bb09bf099c088b1cf64bd27516a6e07f4684344873564bb66a67"
      },
      {
        "path": "web/assets/assets/KaTeX_Script-Regular-D3wIWfF6.woff2",
        "bytes": 9644,
        "sha256": "036d4e95149b69ff9bcc0cd55771efeb25ffa3947293e69acd78d5ac328c684b"
      },
      {
        "path": "web/assets/assets/KaTeX_Script-Regular-D5yQViql.woff",
        "bytes": 10588,
        "sha256": "d96cdf2b3bdd4d64a8fd5f74a4c467f123a8a73931cd435889f08ffaf9bf947a"
      },
      {
        "path": "web/assets/assets/KaTeX_Size1-Regular-C195tn64.woff",
        "bytes": 6496,
        "sha256": "c943cc986384f59e86bea5fd7dc50a9c4dfe567a7c05eb40d6790720dead97c9"
      },
      {
        "path": "web/assets/assets/KaTeX_Size1-Regular-Dbsnue_I.ttf",
        "bytes": 12228,
        "sha256": "95b6d2f1a50173bfedb8c63e1d1c99b10427d0a4df4201cb44513b226951a22b"
      },
      {
        "path": "web/assets/assets/KaTeX_Size1-Regular-mCD8mA8B.woff2",
        "bytes": 5468,
        "sha256": "6b47c40166b6dbe21a5dfca7718413f2147fd2399be1ba605d8ad39cedf25dfe"
      },
      {
        "path": "web/assets/assets/KaTeX_Size2-Regular-B7gKUWhC.ttf",
        "bytes": 11508,
        "sha256": "a6b2099fb555c60e3a0db3a08842ebf1d732c6eb4e4bf44913613bed4fc4e39b"
      },
      {
        "path": "web/assets/assets/KaTeX_Size2-Regular-Dy4dx90m.woff2",
        "bytes": 5208,
        "sha256": "d04c54219f9eaec6d4d4fd42dfb28785975a4794d6b2fc71e566b9cd6db842dd"
      },
      {
        "path": "web/assets/assets/KaTeX_Size2-Regular-oD1tc_U0.woff",
        "bytes": 6188,
        "sha256": "2014c523c3210bcc166648c4d4cc57f05b747df07a24277bf71c51e67dc79e3d"
      },
      {
        "path": "web/assets/assets/KaTeX_Size3-Regular-CTq5MqoE.woff",
        "bytes": 4420,
        "sha256": "6ab6b62e9b62dae2c00dd90f791bd10950be0ecc3490d7d6045f51c2e8fe0949"
      },
      {
        "path": "web/assets/assets/KaTeX_Size3-Regular-DgpXs0kz.ttf",
        "bytes": 7588,
        "sha256": "500e04d54f0d51666332c9d2089aa803be22aa878eca539e59fa53c6e522b082"
      },
      {
        "path": "web/assets/assets/KaTeX_Size4-Regular-BF-4gkZK.woff",
        "bytes": 5980,
        "sha256": "99f9c6750b489c9462bf04900bd3f939df9b829339daaaaa99ef5495cdddea58"
      },
      {
        "path": "web/assets/assets/KaTeX_Size4-Regular-DWFBv043.ttf",
        "bytes": 10364,
        "sha256": "c647367d1dd4e162468717d020e1fc0f1dc5c26ebfdffbe55261713bf88c5877"
      },
      {
        "path": "web/assets/assets/KaTeX_Size4-Regular-Dl5lxZxV.woff2",
        "bytes": 4928,
        "sha256": "a4af7d414440a1c1790825cfb700cf9cf43b0f2c4b04f0ebc523011ad9853ec0"
      },
      {
        "path": "web/assets/assets/KaTeX_Typewriter-Regular-C0xS9mPB.woff",
        "bytes": 16028,
        "sha256": "e14fed02b1aba7ce9f5afd5844b5d0321b22351febc720e0de8b8723527609f7"
      },
      {
        "path": "web/assets/assets/KaTeX_Typewriter-Regular-CO6r4hn1.woff2",
        "bytes": 13568,
        "sha256": "71d517d67827787cfabdf186914cc3358eda539e37931941f2b2fd4a21f68c0b"
      },
      {
        "path": "web/assets/assets/KaTeX_Typewriter-Regular-D3Ib7_Hf.ttf",
        "bytes": 27556,
        "sha256": "f01f3e87d9c6a61c0c081ceb577abd864eb00a612f7ac1620dd6915fad2ef5aa"
      },
      {
        "path": "web/assets/assets/LegalPage-DoIWc69w.js",
        "bytes": 2161,
        "sha256": "3b56799adbcf4afa6ce4b4050ea08fa029cc9f07823df99a551e8903b8b234a7"
      },
      {
        "path": "web/assets/assets/LoginPage-BnO-2IPW.js",
        "bytes": 4231,
        "sha256": "37f3c6bc4cde34636490b39964d1d475e49a2381384048a8a1cad0c060823d40"
      },
      {
        "path": "web/assets/assets/MoodleConnectPage-DG2J5ozF.js",
        "bytes": 3063,
        "sha256": "0421174cb3ae9deed8ad8aac4b404125fdbe71a0eae10f60066ab734c6f50d50"
      },
      {
        "path": "web/assets/assets/MoodleManagementPage-nGkV75cX.js",
        "bytes": 4480,
        "sha256": "61b70a004f765bfc393c3081823453f0e0714ed00181de7acb7f584db2c1db55"
      },
      {
        "path": "web/assets/assets/OnpremLoginPage-CI--SkQD.js",
        "bytes": 1607,
        "sha256": "207de11134916db4980d91f7471c515d2ec029d50f92e86e5ccf911c240e5d94"
      },
      {
        "path": "web/assets/assets/PricingPage-AJoXA81A.js",
        "bytes": 4560,
        "sha256": "394dce95d3ca85c9c14f5a4d9327041e77fbe3cc6bee8f50c860f55a8a343161"
      },
      {
        "path": "web/assets/assets/ResetPasswordPage-CoWm46A-.js",
        "bytes": 2653,
        "sha256": "cc07106d931fdf7d8a82faf46e4afee654c2a795d0a2d4697a0b7fda16b857ca"
      },
      {
        "path": "web/assets/assets/SettingsPage-BR3YGcfu.js",
        "bytes": 31971,
        "sha256": "7dddd0af8e9ab8ee23278ad5e8ec6517dcd5238754ae88b1e7145c0f59db3585"
      },
      {
        "path": "web/assets/assets/SharePage-BDijXe-k.js",
        "bytes": 6078,
        "sha256": "0310472533f1378d360398997dabfe389dfcc78d1ec400ae392ddebdb60b370d"
      },
      {
        "path": "web/assets/assets/SignupCompletePage-DbofpKjC.js",
        "bytes": 1324,
        "sha256": "cd2089119d0685c9459943db49acee78eaf648cf66472a01010377b490adde16"
      },
      {
        "path": "web/assets/assets/SignupPage-Dt9CEx2Q.js",
        "bytes": 355,
        "sha256": "83e1dca9282b6903c963e82e5be480ef9169a78077b78eef2dfdc0d98dc44a3a"
      },
      {
        "path": "web/assets/assets/TagBadge-CJzy6-zF.js",
        "bytes": 4164,
        "sha256": "6a9ba055621bfcfde38490b10a79a3f5f42f03456b0a7a7605d7f95088c9a159"
      },
      {
        "path": "web/assets/assets/TagManagementModal-BL192KhI.js",
        "bytes": 3458,
        "sha256": "41ad43464ebb41cdcd3e252bde16c2b55b5c4cf644ef2dc455024e86695ea390"
      },
      {
        "path": "web/assets/assets/TagSelector-fe-oomJn.js",
        "bytes": 4829,
        "sha256": "c2e525e3e6ea5e9565eb342ff48697a8ae2343dbe5419ad2e916ee69ad9eb0f1"
      },
      {
        "path": "web/assets/assets/TeachingConnectPage-6f6OjJuY.js",
        "bytes": 3583,
        "sha256": "1925387e91559172dd8c07ef02d8155d1f29d11f2d55d1435cb3b52138c96535"
      },
      {
        "path": "web/assets/assets/TryPage-B2XXRud1.js",
        "bytes": 1552,
        "sha256": "538acc5e420b473aee2aa5d3afbe0a138a1430e4c366631649fc4376a3850ebc"
      },
      {
        "path": "web/assets/assets/VideoCourseDetailPage-B7AgGqo6.js",
        "bytes": 46721,
        "sha256": "aa5713cf4753b6cec1dc6c2ad409ac68f7925b6f32268deda41dd7b8e52cbdc7"
      },
      {
        "path": "web/assets/assets/VideoCoursesPage-CBnU89hf.js",
        "bytes": 10659,
        "sha256": "253933ba0368d4a69fc3594b2b265476b213aa5529e6e9a9fdb126196e624dfc"
      },
      {
        "path": "web/assets/assets/VideoDetailPage-a-ksyhOd.js",
        "bytes": 20911,
        "sha256": "7c2558348fe11f69eec9dfdc07eee75b6b84c2a00febf5772db7da3190497686"
      },
      {
        "path": "web/assets/assets/VideoLibraryPage-DGwtyGBP.js",
        "bytes": 28635,
        "sha256": "dcae54783d55d2c686caffbc5ed012e47de25e2c1fb557903215a69928c6e980"
      },
      {
        "path": "web/assets/assets/ViewerActionsMenu-BiydV-_2.js",
        "bytes": 1627,
        "sha256": "741f90471cee69dbe2fe84d177f793d0fd037d33690a6c9edab33e04633618e2"
      },
      {
        "path": "web/assets/assets/checkbox-DdfUp5vL.js",
        "bytes": 5313,
        "sha256": "ee74b5332c5cbc293fd21f32ab79866edf29e72397cb8bc0aa40e096afcb05a7"
      },
      {
        "path": "web/assets/assets/chip-label-ezDv-5Y2.js",
        "bytes": 4916,
        "sha256": "e1b8b628de4e67c6196849c9829c2d6a18bc8922a2ab2aac854025ddfccebdd1"
      },
      {
        "path": "web/assets/assets/cn-DKBHe3o7.js",
        "bytes": 29944,
        "sha256": "18bc4467691ccf91bcc4b8f5a96608634121deb8b63d40e82e217261512a5d9d"
      },
      {
        "path": "web/assets/assets/config-HB7U1Ixk.js",
        "bytes": 133083,
        "sha256": "4dc36c076b5810a7dda0787c827a6bead80b53c4ed2630e516b9e393fa925451"
      },
      {
        "path": "web/assets/assets/course-access-CDCzy4D9.js",
        "bytes": 175,
        "sha256": "81ea74821e0ae567351e80fdb5dcb753c2d85136367cfff76846e563c494aec0"
      },
      {
        "path": "web/assets/assets/course-editing-DxVhJiFL.js",
        "bytes": 867,
        "sha256": "8115eaa777506a3078217955fb5138f44603c28820fd634955e50452cd111011"
      },
      {
        "path": "web/assets/assets/dist-BhlkPpaj.js",
        "bytes": 649,
        "sha256": "00c2cd6fb110b99334156041f3b55d23e42b3624ec3feb7ab7fd196b20d05bb4"
      },
      {
        "path": "web/assets/assets/embed-CPeWwTLA.js",
        "bytes": 2039,
        "sha256": "ce6f46775d9649d5bb1e39ca65ed25ff4493fe590ff8dcc9696168025af190a6"
      },
      {
        "path": "web/assets/assets/i18n-BpitDItR.js",
        "bytes": 50893,
        "sha256": "590b49ca75849707adbe6337a15f3f98f17c7b3782fb66c1ec459b9be0b0c7b0"
      },
      {
        "path": "web/assets/assets/index-DH8H6YYK.css",
        "bytes": 149826,
        "sha256": "12440b2f94fc7195a1148190c118249d276d593c6bd1cc713105d093db25e4a4"
      },
      {
        "path": "web/assets/assets/index-L0kQnXVX.js",
        "bytes": 419174,
        "sha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e"
      },
      {
        "path": "web/assets/assets/input-KP71qgbw.js",
        "bytes": 1537,
        "sha256": "3ad304a1aaa5e2e2e6b68ba7a95e063bdcf44f21f007f80b9121ed7fc07401ff"
      },
      {
        "path": "web/assets/assets/label-BfNBVJSB.js",
        "bytes": 573,
        "sha256": "e31033eaa4412350fa18e18525a32bde33c56ce5287414a798deddc24fec391d"
      },
      {
        "path": "web/assets/assets/link-CW0T2Hwa.js",
        "bytes": 1528,
        "sha256": "b98e79674ac56943bc5c6a5ce41e1c38cc286279aa3e467bc1641a4dc15b9f1e"
      },
      {
        "path": "web/assets/assets/notification-banner-DKw0B0-2.js",
        "bytes": 40565,
        "sha256": "910e0f425c9cf6d8c0437adf5b0bfff72e92189946a18d03e5f39c770e8345f2"
      },
      {
        "path": "web/assets/assets/oauthResume-CtRBhsd-.js",
        "bytes": 437,
        "sha256": "c1f2d057f7e052ea6f0230c22c857397cd5dcd1d235433d781797afe0e0e357e"
      },
      {
        "path": "web/assets/assets/progress-indicator-ToAcG-cD.js",
        "bytes": 5552,
        "sha256": "98a5e9b7785a763c5371961b50c934bd3841b4d9e1beb30b62fedeb3ec67fd19"
      },
      {
        "path": "web/assets/assets/requirement-badge-DxKu-W52.js",
        "bytes": 579,
        "sha256": "214332cd53b619ce3f2c8dcfc1b120682a5f1fcd85ecad28bd2ed51722065b4a"
      },
      {
        "path": "web/assets/assets/rolldown-runtime-XKyaHtl9.js",
        "bytes": 726,
        "sha256": "548d1dbf321e7d2ae804fcc158b588706a7c52f8ca175de1490c6ccb4dbe55b7"
      },
      {
        "path": "web/assets/assets/select-CMZlTkOr.js",
        "bytes": 4138,
        "sha256": "28c98cf49bb041e8d5623e68d0a310365f120b8ab4ef800693a062a0a52edd22"
      },
      {
        "path": "web/assets/assets/support-text-q4HoHtB5.js",
        "bytes": 418,
        "sha256": "57a79e41d58fe2d61abc4898b8e779bcf25ab1c5fb7710649b37d28020fb43c7"
      },
      {
        "path": "web/assets/assets/textarea--mqZsgCC.js",
        "bytes": 1477,
        "sha256": "bcd23989e9604b567073e204118d25bcba090fff32ace32479c52c411b29b969"
      },
      {
        "path": "web/assets/assets/useAuth-CyySO1IG.js",
        "bytes": 389,
        "sha256": "7c1e7ae75ac766c1b238a274b439c328dc9da34c0f1c6bfb2c93c7f300a5969f"
      },
      {
        "path": "web/assets/assets/useAuthForm-DxL5jDIq.js",
        "bytes": 880,
        "sha256": "a07fadafdf602572959b02c164697d4a489bd39952b9afa3a2ced6726013c0b8"
      },
      {
        "path": "web/assets/assets/useInfiniteScroll-bIcRnTQI.js",
        "bytes": 426,
        "sha256": "9476e0fb3f6c23425e176e35729f20ff08ac7d3cca6c87f2ac5c051c80f961e9"
      },
      {
        "path": "web/assets/assets/useVideoPlayback-Bv5fr4tV.css",
        "bytes": 29802,
        "sha256": "5f55619c8af4078ea14d38c87508aae338365a5a17294017f6e0aab807b48b2d"
      },
      {
        "path": "web/assets/assets/useVideoPlayback-hbvt6YA3.js",
        "bytes": 485815,
        "sha256": "5e58265391ef8f9973b83080c2c5ac2114861a556d252817b66f027b36a7976b"
      },
      {
        "path": "web/assets/assets/useVideoStats-C8uhXFBV.js",
        "bytes": 388,
        "sha256": "9e7347ab3fe90c8eb1e6a3dae5077f6842799b759a485528a0dd0514ebb02e01"
      },
      {
        "path": "web/assets/assets/vendor-charts-DlYYzsVH.js",
        "bytes": 396322,
        "sha256": "e7bac398c1a675e20cd16ca50b8aacdaded359b698c55a65698c77cfcaf9f768"
      },
      {
        "path": "web/assets/assets/vendor-dnd-C54hGhAx.js",
        "bytes": 44262,
        "sha256": "0093f2fcd64da5a8473391b965433f56263b04c794ddf19ccf3f97e20c44ea99"
      },
      {
        "path": "web/assets/assets/vendor-i18n-BbLWQ5xQ.js",
        "bytes": 48980,
        "sha256": "c2e20a35d794ed81e428701a91d455aeb533cab4136a3795521c6b759f096c83"
      },
      {
        "path": "web/assets/assets/vendor-query-BpstyzIF.js",
        "bytes": 60319,
        "sha256": "0204e52ff02e1085252db85ce431edcd7186bff1ae75d9df14c0d93b442ffeef"
      },
      {
        "path": "web/assets/assets/vendor-radix-C_VU0mHS.js",
        "bytes": 92242,
        "sha256": "1c23654c827055738bc2cbe11164aad0a496189efe59c5e1e85446c33631d184"
      },
      {
        "path": "web/assets/assets/vendor-ui-CnQmAjvn.js",
        "bytes": 13738,
        "sha256": "69ac3fad25cc8124bd141c828379fdb8ef71bbde9e366425f8219b86449b61e6"
      },
      {
        "path": "web/assets/assets/videoCompression.worker-DO8ZszLh.js",
        "bytes": 626878,
        "sha256": "fa7d1b6e111272b167536e894299ed47a8e98efc9aa4cd6af310752a6593a3e6"
      },
      {
        "path": "web/assets/demo/explain-en-poster.webp",
        "bytes": 22512,
        "sha256": "ce9426ec935a31029f334b229eb0494de84688ca37e4d43ce171759494af4b6e"
      },
      {
        "path": "web/assets/demo/explain-en.mp4",
        "bytes": 413000,
        "sha256": "134cfdffcdbb88a324011b200387daaa6a3ac3cf0ba320e65b613e5d829b8445"
      },
      {
        "path": "web/assets/demo/explain-en.vtt",
        "bytes": 943,
        "sha256": "3cbaaf889854ec5262c22dec43ebfbd0f2a250889ce2ce343846eeed933de6a2"
      },
      {
        "path": "web/assets/demo/explain-ja-poster.webp",
        "bytes": 23346,
        "sha256": "74baaab9894ecfa3d6fbdc25a689ce3ba1a4cfd38d4ba281f43dcd53c4836527"
      },
      {
        "path": "web/assets/demo/explain-ja.mp4",
        "bytes": 434485,
        "sha256": "70006fcf00d42b93347975244d6fb7d2424b8a0da69e7e52fa85115e1c21c985"
      },
      {
        "path": "web/assets/demo/explain-ja.vtt",
        "bytes": 1091,
        "sha256": "42898f8398a2648f1482ed9164ae031d1e202ed95e0ab75f7b3c286c290c5afd"
      },
      {
        "path": "web/assets/demo/provider-demo-en-poster.webp",
        "bytes": 76624,
        "sha256": "0258a11e5c2e939c6a3ff90d86c2437cbe73581c38ad1a561bbf34851aa08f75"
      },
      {
        "path": "web/assets/demo/provider-demo-en.mp4",
        "bytes": 4524768,
        "sha256": "83e57f4a4f3270e1248e23e59d9d4d9a033b9e477c70622843b16c83889f9067"
      },
      {
        "path": "web/assets/demo/provider-demo-en.vtt",
        "bytes": 3185,
        "sha256": "881fb47c55c5e6d542f1f424e1c9dc393dd287d0c818265434e25580ccb6a749"
      },
      {
        "path": "web/assets/demo/provider-demo-ja-poster.webp",
        "bytes": 68296,
        "sha256": "f0b7929f44b29daafd5aaba75e75a07eb5bf6d9a3173c6c3a804d56f2adb1afb"
      },
      {
        "path": "web/assets/demo/provider-demo-ja.mp4",
        "bytes": 14498498,
        "sha256": "8dc5f5bc30e596f3493025b282da68f0d640a8a734f895864d8e6c72725dacde"
      },
      {
        "path": "web/assets/demo/provider-demo-ja.vtt",
        "bytes": 3117,
        "sha256": "eb5403f6cd9902455b69ca11aaeb56be5bebfdfdcaa6ef25791097da76751808"
      },
      {
        "path": "web/assets/demo/student-demo-en-poster.webp",
        "bytes": 80042,
        "sha256": "5b0ae1950e5b7d2bdc364f11fd118697d2fb3e71d34aa9db616cbefeadd740b0"
      },
      {
        "path": "web/assets/demo/student-demo-en.mp4",
        "bytes": 3518892,
        "sha256": "763862ba3d35d195cf86a764b619a5c0cc1d626d87ae4d4b2afea74c4e0f6a6e"
      },
      {
        "path": "web/assets/demo/student-demo-en.vtt",
        "bytes": 565,
        "sha256": "49a2c2fe750d3fdfb08afb4b81ee081adfe4fd554a1cc824e747d4623d0aedfd"
      },
      {
        "path": "web/assets/demo/student-demo-ja-poster.webp",
        "bytes": 72412,
        "sha256": "aee86f52ca0460fe987e101a3fabe5290a72cebde7c0870a8e3fdb075fcb6573"
      },
      {
        "path": "web/assets/demo/student-demo-ja.mp4",
        "bytes": 3275460,
        "sha256": "2fc1057093c967e63bfba2815b3b724b738ebe2fcf0f566601f13c2d5b815990"
      },
      {
        "path": "web/assets/demo/student-demo-ja.vtt",
        "bytes": 647,
        "sha256": "47ddb506679390f748ffa827573c4bdff92b2ac9ed9d1465629ceb6a34bd82e0"
      },
      {
        "path": "web/assets/en/guides.html",
        "bytes": 17141,
        "sha256": "3b4a3513b298ebf2661ee95d72d911aa7e252465b7f5856e0cd743a91dbb1214"
      },
      {
        "path": "web/assets/en/guides/class-recordings-for-review.html",
        "bytes": 25745,
        "sha256": "152f6effaf8a18caa06c29b5b36a9ece05d442a536c5153805d832c3568b40aa"
      },
      {
        "path": "web/assets/en/guides/how-ai-answers-work.html",
        "bytes": 25687,
        "sha256": "8aee4ec087508866f4934db45c9003d482852db840521733a4338181b05d9b5f"
      },
      {
        "path": "web/assets/en/guides/online-course-questions.html",
        "bytes": 28755,
        "sha256": "9317320fd37d8fa1aa29792aa20dd56788ec3641dcb2a3efc836c6908c562659"
      },
      {
        "path": "web/assets/en/guides/training-video-questions.html",
        "bytes": 29028,
        "sha256": "690de6f80f46089b04159f22fba7fa26a2bccb6fda95a33fb1e2e5ce295de0b7"
      },
      {
        "path": "web/assets/en/index.html",
        "bytes": 49791,
        "sha256": "7df85d37cc63d74f0d890b27c77695772592d06e07bedadf3ba923a1fe63fbbc"
      },
      {
        "path": "web/assets/en/legal.html",
        "bytes": 20274,
        "sha256": "38d66c801b7700163b25b6244944cd7e30486a93d666d44db7ae2f035e27a2cf"
      },
      {
        "path": "web/assets/en/pricing.html",
        "bytes": 20605,
        "sha256": "2ca7e89d1b6cd6ee4a9a84ca236ab205350c51b37e06c94a6b04cf7db9d765fa"
      },
      {
        "path": "web/assets/en/privacy.html",
        "bytes": 27494,
        "sha256": "6063789f95e4824316a23c0fd5b039b6ab174fab2c6488addae0a7a925ce6c42"
      },
      {
        "path": "web/assets/en/refund.html",
        "bytes": 20952,
        "sha256": "19570df5e334698f18cd58ce798c856fa7092cd1fbcc39e3df61bd2e9e65eb9b"
      },
      {
        "path": "web/assets/en/terms.html",
        "bytes": 24247,
        "sha256": "c35de91fe7930af392d05456904f767ed111f45d9a1ed2ab00f538bcbb75dfd8"
      },
      {
        "path": "web/assets/en/try.html",
        "bytes": 40273,
        "sha256": "a61519f82d53c9eade5a7375da737d60eb0211d8acea87137bff9e9f365e1eb5"
      },
      {
        "path": "web/assets/favicon.ico",
        "bytes": 2287,
        "sha256": "efa1ddb2b927062a167572b6f23f11e7512ff095df05ff3a4a3b1082982449a5"
      },
      {
        "path": "web/assets/guides.html",
        "bytes": 17543,
        "sha256": "0f655aebdf1d430017bf8e41d1f3bc8e8aaf64eb28a3687e89bacf40c01cd3fd"
      },
      {
        "path": "web/assets/guides/class-recordings-for-review.html",
        "bytes": 26470,
        "sha256": "dc89e5a981c4b81309e193ccc327fa60033dc95c0c84cca5e8987429d0303842"
      },
      {
        "path": "web/assets/guides/how-ai-answers-work.html",
        "bytes": 26698,
        "sha256": "e3ec4494f6c5dd1abaab02ca58d29e9c487fadaf013da91f0b5ecea7d66c891c"
      },
      {
        "path": "web/assets/guides/online-course-questions.html",
        "bytes": 29940,
        "sha256": "a9d34b54620d916961722d3b7227ebdff82600d205871826056fb1101e105d1e"
      },
      {
        "path": "web/assets/guides/training-video-questions.html",
        "bytes": 30583,
        "sha256": "6664b537ae2c8d581cd7c1e607cbeb93c9a08be8ff11fb2d02dfe8d2780c354d"
      },
      {
        "path": "web/assets/index.html",
        "bytes": 51471,
        "sha256": "b95bc3cb830872831a3838c24b85bffb99794140625e6965abc484488e1308d6"
      },
      {
        "path": "web/assets/legal.html",
        "bytes": 20753,
        "sha256": "7980941e60b7ed1d17e17320edf974957fab390a77e5fbd4cb42aa99f8c33a27"
      },
      {
        "path": "web/assets/licenses/mediabunny.txt",
        "bytes": 16889,
        "sha256": "82348f0e1b52b9d42a360c0a478f360e5bbb79fdc92e3faba0418d0417c9c710"
      },
      {
        "path": "web/assets/llms.txt",
        "bytes": 5239,
        "sha256": "74f037eccdeb157fcb4d7d56ac51bb3a9cbe9ac0a3405838b79ed8e1b69e678b"
      },
      {
        "path": "web/assets/logo.png",
        "bytes": 15468,
        "sha256": "491af3e6cdddad4a7bbe796b3ad8e5e3b1f0d28daf54afc5d7d1861a8e9069f0"
      },
      {
        "path": "web/assets/logo192.png",
        "bytes": 4374,
        "sha256": "949173651852fc725794eb1e3ea2985ce0e7ac0c9c71606e0828762f2bef9f7c"
      },
      {
        "path": "web/assets/logo512.png",
        "bytes": 15468,
        "sha256": "491af3e6cdddad4a7bbe796b3ad8e5e3b1f0d28daf54afc5d7d1861a8e9069f0"
      },
      {
        "path": "web/assets/manifest.json",
        "bytes": 657,
        "sha256": "ea6a00718bbcc5d9c50472bd1c6d1819f996f35c8385d5aa2752cdfb9e0190e2"
      },
      {
        "path": "web/assets/og-image-v2.png",
        "bytes": 350865,
        "sha256": "26377a6d9a1960fb58075c4f3c508effcdbca4057e0fdddcc524ccecb9000b25"
      },
      {
        "path": "web/assets/og-image.png",
        "bytes": 350865,
        "sha256": "26377a6d9a1960fb58075c4f3c508effcdbca4057e0fdddcc524ccecb9000b25"
      },
      {
        "path": "web/assets/pricing.html",
        "bytes": 20700,
        "sha256": "63e55e0227b4ace74f47367cd321c346da5cd2dafde75a413e89b3992b8581f1"
      },
      {
        "path": "web/assets/privacy.html",
        "bytes": 29151,
        "sha256": "3d7f0389e317c14d5011571683ccf214f2b17247e400e2147bb1a5c6c1558bdf"
      },
      {
        "path": "web/assets/refund.html",
        "bytes": 21609,
        "sha256": "119bb8e0da60832b6d0e0611539c99a5bbbbcaa41c1e17aca91f4c5fcb0f5a9c"
      },
      {
        "path": "web/assets/robots.txt",
        "bytes": 912,
        "sha256": "621f4d4ddad74aa1820d876971464d4c643f20db88693a0a903fc6a760a66624"
      },
      {
        "path": "web/assets/sitemap.xml",
        "bytes": 8605,
        "sha256": "893ffaa20a99b04a3c3a3996550d7f04adc5b960bf0b46cc1b41c623d9d946ac"
      },
      {
        "path": "web/assets/terms.html",
        "bytes": 25483,
        "sha256": "5f2836d07074c2e96cfbcf772babbecf361a2c068df691cb8df2daafe862fe15"
      },
      {
        "path": "web/assets/try.html",
        "bytes": 40549,
        "sha256": "5eae6d5d8016a19f320cd5c56cd46a8264180dd99b7f8412cf4de8e0933d29ec"
      },
      {
        "path": "web/worker/README.md",
        "bytes": 111,
        "sha256": "7dcb422f5cee1ffdba563a49da2b0239fb0c325fcee7156b59e110e0fcea2fb9"
      },
      {
        "path": "web/worker/a79ca6f5f2c5435ca117433e92b4946a18c8976f-_headers",
        "bytes": 1994,
        "sha256": "15808f95e78386010eca735e4456a740699942e90348bf796e0ad58946818008"
      },
      {
        "path": "web/worker/index.js",
        "bytes": 22966,
        "sha256": "16b45d40b785d404023a1c78d7fe62f1854eb4b129852349d42ab72e16e6589e"
      },
      {
        "path": "web/worker/index.js.map",
        "bytes": 40695,
        "sha256": "cc1b5fa24866468b30f5883c91b234b9b35345b0fdf3709facbd990174e487a2"
      }
    ]
  },
  "legacy": {
    "source": "c927c956465c72c22e1addf075e5cb36bdae49c3",
    "publicPrefix": "web/assets",
    "assets": [
      "assets/AdminPage-D6RDgJZt.js",
      "assets/AuthPageIntro-Dc9r4edW.js",
      "assets/ConsentPage-DCDuoU2b.js",
      "assets/CourseInvitationPage-BQGAxF5y.js",
      "assets/CourseSharingNotice-D_L_D3ep.js",
      "assets/EmailChangeConfirmPage-CVNwgx_c.js",
      "assets/ErrorMessage-BbxdQ4PH.js",
      "assets/FormField-CIZFQ6B9.js",
      "assets/GuideIndexPage-DW6XHDoM.js",
      "assets/GuidePage-hggJVG-3.js",
      "assets/HomeDashboard-Dhtuzozh.js",
      "assets/InlineSpinner-iZLL__OA.js",
      "assets/KaTeX_AMS-Regular-BQhdFMY1.woff2",
      "assets/KaTeX_AMS-Regular-DMm9YOAa.woff",
      "assets/KaTeX_AMS-Regular-DRggAlZN.ttf",
      "assets/KaTeX_Caligraphic-Bold-ATXxdsX0.ttf",
      "assets/KaTeX_Caligraphic-Bold-BEiXGLvX.woff",
      "assets/KaTeX_Caligraphic-Bold-Dq_IR9rO.woff2",
      "assets/KaTeX_Caligraphic-Regular-CTRA-rTL.woff",
      "assets/KaTeX_Caligraphic-Regular-Di6jR-x-.woff2",
      "assets/KaTeX_Caligraphic-Regular-wX97UBjC.ttf",
      "assets/KaTeX_Fraktur-Bold-BdnERNNW.ttf",
      "assets/KaTeX_Fraktur-Bold-BsDP51OF.woff",
      "assets/KaTeX_Fraktur-Bold-CL6g_b3V.woff2",
      "assets/KaTeX_Fraktur-Regular-CB_wures.ttf",
      "assets/KaTeX_Fraktur-Regular-CTYiF6lA.woff2",
      "assets/KaTeX_Fraktur-Regular-Dxdc4cR9.woff",
      "assets/KaTeX_Main-Bold-Cx986IdX.woff2",
      "assets/KaTeX_Main-Bold-Jm3AIy58.woff",
      "assets/KaTeX_Main-Bold-waoOVXN0.ttf",
      "assets/KaTeX_Main-BoldItalic-DxDJ3AOS.woff2",
      "assets/KaTeX_Main-BoldItalic-DzxPMmG6.ttf",
      "assets/KaTeX_Main-BoldItalic-SpSLRI95.woff",
      "assets/KaTeX_Main-Italic-3WenGoN9.ttf",
      "assets/KaTeX_Main-Italic-BMLOBm91.woff",
      "assets/KaTeX_Main-Italic-NWA7e6Wa.woff2",
      "assets/KaTeX_Main-Regular-B22Nviop.woff2",
      "assets/KaTeX_Main-Regular-Dr94JaBh.woff",
      "assets/KaTeX_Main-Regular-ypZvNtVU.ttf",
      "assets/KaTeX_Math-BoldItalic-B3XSjfu4.ttf",
      "assets/KaTeX_Math-BoldItalic-CZnvNsCZ.woff2",
      "assets/KaTeX_Math-BoldItalic-iY-2wyZ7.woff",
      "assets/KaTeX_Math-Italic-DA0__PXp.woff",
      "assets/KaTeX_Math-Italic-flOr_0UB.ttf",
      "assets/KaTeX_Math-Italic-t53AETM-.woff2",
      "assets/KaTeX_SansSerif-Bold-CFMepnvq.ttf",
      "assets/KaTeX_SansSerif-Bold-D1sUS0GD.woff2",
      "assets/KaTeX_SansSerif-Bold-DbIhKOiC.woff",
      "assets/KaTeX_SansSerif-Italic-C3H0VqGB.woff2",
      "assets/KaTeX_SansSerif-Italic-DN2j7dab.woff",
      "assets/KaTeX_SansSerif-Italic-YYjJ1zSn.ttf",
      "assets/KaTeX_SansSerif-Regular-BNo7hRIc.ttf",
      "assets/KaTeX_SansSerif-Regular-CS6fqUqJ.woff",
      "assets/KaTeX_SansSerif-Regular-DDBCnlJ7.woff2",
      "assets/KaTeX_Script-Regular-C5JkGWo-.ttf",
      "assets/KaTeX_Script-Regular-D3wIWfF6.woff2",
      "assets/KaTeX_Script-Regular-D5yQViql.woff",
      "assets/KaTeX_Size1-Regular-C195tn64.woff",
      "assets/KaTeX_Size1-Regular-Dbsnue_I.ttf",
      "assets/KaTeX_Size1-Regular-mCD8mA8B.woff2",
      "assets/KaTeX_Size2-Regular-B7gKUWhC.ttf",
      "assets/KaTeX_Size2-Regular-Dy4dx90m.woff2",
      "assets/KaTeX_Size2-Regular-oD1tc_U0.woff",
      "assets/KaTeX_Size3-Regular-CTq5MqoE.woff",
      "assets/KaTeX_Size3-Regular-DgpXs0kz.ttf",
      "assets/KaTeX_Size4-Regular-BF-4gkZK.woff",
      "assets/KaTeX_Size4-Regular-DWFBv043.ttf",
      "assets/KaTeX_Size4-Regular-Dl5lxZxV.woff2",
      "assets/KaTeX_Typewriter-Regular-C0xS9mPB.woff",
      "assets/KaTeX_Typewriter-Regular-CO6r4hn1.woff2",
      "assets/KaTeX_Typewriter-Regular-D3Ib7_Hf.ttf",
      "assets/LegalPage-DoIWc69w.js",
      "assets/LoginPage-BnO-2IPW.js",
      "assets/MoodleConnectPage-DG2J5ozF.js",
      "assets/MoodleManagementPage-nGkV75cX.js",
      "assets/OnpremLoginPage-CI--SkQD.js",
      "assets/PricingPage-AJoXA81A.js",
      "assets/ResetPasswordPage-CoWm46A-.js",
      "assets/SettingsPage-BR3YGcfu.js",
      "assets/SharePage-BDijXe-k.js",
      "assets/SignupCompletePage-DbofpKjC.js",
      "assets/SignupPage-Dt9CEx2Q.js",
      "assets/TagBadge-CJzy6-zF.js",
      "assets/TagManagementModal-BL192KhI.js",
      "assets/TagSelector-fe-oomJn.js",
      "assets/TeachingConnectPage-6f6OjJuY.js",
      "assets/TryPage-B2XXRud1.js",
      "assets/VideoCourseDetailPage-B7AgGqo6.js",
      "assets/VideoCoursesPage-CBnU89hf.js",
      "assets/VideoDetailPage-a-ksyhOd.js",
      "assets/VideoLibraryPage-DGwtyGBP.js",
      "assets/ViewerActionsMenu-BiydV-_2.js",
      "assets/checkbox-DdfUp5vL.js",
      "assets/chip-label-ezDv-5Y2.js",
      "assets/cn-DKBHe3o7.js",
      "assets/config-HB7U1Ixk.js",
      "assets/course-access-CDCzy4D9.js",
      "assets/course-editing-DxVhJiFL.js",
      "assets/dist-BhlkPpaj.js",
      "assets/embed-CPeWwTLA.js",
      "assets/i18n-BpitDItR.js",
      "assets/index-DH8H6YYK.css",
      "assets/index-L0kQnXVX.js",
      "assets/input-KP71qgbw.js",
      "assets/label-BfNBVJSB.js",
      "assets/link-CW0T2Hwa.js",
      "assets/notification-banner-DKw0B0-2.js",
      "assets/oauthResume-CtRBhsd-.js",
      "assets/progress-indicator-ToAcG-cD.js",
      "assets/requirement-badge-DxKu-W52.js",
      "assets/rolldown-runtime-XKyaHtl9.js",
      "assets/select-CMZlTkOr.js",
      "assets/support-text-q4HoHtB5.js",
      "assets/textarea--mqZsgCC.js",
      "assets/useAuth-CyySO1IG.js",
      "assets/useAuthForm-DxL5jDIq.js",
      "assets/useInfiniteScroll-bIcRnTQI.js",
      "assets/useVideoPlayback-Bv5fr4tV.css",
      "assets/useVideoPlayback-hbvt6YA3.js",
      "assets/useVideoStats-C8uhXFBV.js",
      "assets/vendor-charts-DlYYzsVH.js",
      "assets/vendor-dnd-C54hGhAx.js",
      "assets/vendor-i18n-BbLWQ5xQ.js",
      "assets/vendor-query-BpstyzIF.js",
      "assets/vendor-radix-C_VU0mHS.js",
      "assets/vendor-ui-CnQmAjvn.js",
      "assets/videoCompression.worker-DO8ZszLh.js"
    ],
    "symbolicImports": {
      "assets/i18n-BpitDItR.js": [
        {
          "expression": "e.module",
          "mode": "browser-router-no-framework-manifest",
          "moduleUrls": []
        }
      ]
    },
    "archiveSha256": "eca1f8cd5e000fe499c2ee2662d939a5a1088d7f13400dd51019f9deff3224d9",
    "preloadHelpers": [
      {
        "file": "assets/index-L0kQnXVX.js",
        "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
        "binding": "Ct",
        "sha256": "fb7f534f8d1036e71f700a4da058249714198ed0d1cda2ed8fb5048805d25a45",
        "prefix": {
          "binding": "yt",
          "sha256": "f00975e3e32e141b9fbdaf8a9719abc376922ffa6abd6d788db50d6b4af9976f"
        },
        "exports": [],
        "calls": [
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 402775,
            "sha256": "6b942ab1082d6355cff60b1ac7ffaa5255cfbbc2f050f37c29ff2af00806d863"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 403769,
            "sha256": "aa5f129261aa86b79512f2087be92f3d9eba7c7bf2878e53f4e68939d3c7a6e4"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 403913,
            "sha256": "520b4e1adf790cd9de9d85594de4dd924cefac77530735f82ec017651753c431"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404053,
            "sha256": "7fe687251afbc19a70ec5a5215c9dd665cceec955221042fb093689fd467e055"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404172,
            "sha256": "534ce8f0311cf4b6fdb475fe180d89cf3ac39a34fada69d47919ab5afdedfefc"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404295,
            "sha256": "c805170d13e5a8a2dba79603ab8e777166abc4ca49f68e7f955ea842ca1b1e83"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404402,
            "sha256": "09a96043af24a27b8c98c68df56dc7ea833338c2ecf62ace94ca14754a04708e"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404528,
            "sha256": "cf84ab596abe756d9598f2c57665553dca5c22757c0d58704d06a33a0fbb128c"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404634,
            "sha256": "a3c293698fdd588f46385033224ab41c4e7ace53e3e3b5df4aaa645a1a7881ed"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404758,
            "sha256": "10a828fc4ebde6673c75972f77a20974db1c659f10e978ac5f3affab014d35cc"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404919,
            "sha256": "7ffd4e80df6f5302c59cc3f1245a71581fb76c6f2176e99d7f92162ad9d4d3af"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405071,
            "sha256": "4127b2558003aaad4eba5c6145be13007b0f55db74223e3419b7645bb63ccdee"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405220,
            "sha256": "d2b78957cab92961abd5d45f71326f6072eafa9bbb792ad1c4695c0ee2875544"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405410,
            "sha256": "8b4e348721ddc74ec53ad6b91c643bd1a5701a5ddbd9b1c66bb09f3ca471c1ff"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405561,
            "sha256": "fa7a868bca30a9b88394a931a024fba39e5c41c907b306421299a15f1ecc741c"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405694,
            "sha256": "2bbebfb04f4572f83c47db08f127a05fc0c1714da309d0fecf5a2767691c06d0"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405834,
            "sha256": "5ca50f0a9d7aa49e8c2a8aff1aa1326fb9b41ef008d84a50d1ba8fed1f149e67"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405986,
            "sha256": "fa3d782efc5a0cc7a7d1fd4ab731379e43359839714519a7234a95311d7fb85f"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406086,
            "sha256": "83fc3fc07a202d63e201b745d805e28e0ae240ff377d2ca01fa06c3d6a463eec"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406181,
            "sha256": "22daecf61b14989c3cf32ec08404053205a6bb0af3542349e96b7a856a2af29e"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406321,
            "sha256": "fc62637bea09a799c9f20e15e6a9b693324c32d1afc917992d123d45fad5434f"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406421,
            "sha256": "96eec385511ad7deb86bd82f715363b26eef73bb9e0d6a77e5795a65c8fea322"
          }
        ]
      }
    ],
    "preloadTables": [
      {
        "file": "assets/index-L0kQnXVX.js",
        "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
        "binding": "__vite__mapDeps",
        "sha256": "5476ac4f8f38cbc951885e8b2e7dc88c9cdabb64d93ad81a540f715dd2a49913",
        "entries": [
          "assets/HomeDashboard-Dhtuzozh.js",
          "assets/vendor-query-BpstyzIF.js",
          "assets/rolldown-runtime-XKyaHtl9.js",
          "assets/vendor-charts-DlYYzsVH.js",
          "assets/course-access-CDCzy4D9.js",
          "assets/useVideoStats-C8uhXFBV.js",
          "assets/LoginPage-BnO-2IPW.js",
          "assets/i18n-BpitDItR.js",
          "assets/vendor-i18n-BbLWQ5xQ.js",
          "assets/config-HB7U1Ixk.js",
          "assets/useAuthForm-DxL5jDIq.js",
          "assets/AuthPageIntro-Dc9r4edW.js",
          "assets/FormField-CIZFQ6B9.js",
          "assets/label-BfNBVJSB.js",
          "assets/dist-BhlkPpaj.js",
          "assets/cn-DKBHe3o7.js",
          "assets/input-KP71qgbw.js",
          "assets/requirement-badge-DxKu-W52.js",
          "assets/support-text-q4HoHtB5.js",
          "assets/ErrorMessage-BbxdQ4PH.js",
          "assets/notification-banner-DKw0B0-2.js",
          "assets/InlineSpinner-iZLL__OA.js",
          "assets/progress-indicator-ToAcG-cD.js",
          "assets/oauthResume-CtRBhsd-.js",
          "assets/SignupPage-Dt9CEx2Q.js",
          "assets/SignupCompletePage-DbofpKjC.js",
          "assets/EmailChangeConfirmPage-CVNwgx_c.js",
          "assets/vendor-ui-CnQmAjvn.js",
          "assets/ConsentPage-DCDuoU2b.js",
          "assets/TeachingConnectPage-6f6OjJuY.js",
          "assets/select-CMZlTkOr.js",
          "assets/vendor-radix-C_VU0mHS.js",
          "assets/MoodleConnectPage-DG2J5ozF.js",
          "assets/MoodleManagementPage-nGkV75cX.js",
          "assets/link-CW0T2Hwa.js",
          "assets/VideoLibraryPage-DGwtyGBP.js",
          "assets/TagBadge-CJzy6-zF.js",
          "assets/useAuth-CyySO1IG.js",
          "assets/chip-label-ezDv-5Y2.js",
          "assets/useInfiniteScroll-bIcRnTQI.js",
          "assets/textarea--mqZsgCC.js",
          "assets/TagSelector-fe-oomJn.js",
          "assets/TagManagementModal-BL192KhI.js",
          "assets/VideoDetailPage-a-ksyhOd.js",
          "assets/embed-CPeWwTLA.js",
          "assets/ViewerActionsMenu-BiydV-_2.js",
          "assets/VideoCoursesPage-CBnU89hf.js",
          "assets/course-editing-DxVhJiFL.js",
          "assets/vendor-dnd-C54hGhAx.js",
          "assets/VideoCourseDetailPage-B7AgGqo6.js",
          "assets/useVideoPlayback-hbvt6YA3.js",
          "assets/checkbox-DdfUp5vL.js",
          "assets/useVideoPlayback-Bv5fr4tV.css",
          "assets/CourseSharingNotice-D_L_D3ep.js",
          "assets/SharePage-BDijXe-k.js",
          "assets/CourseInvitationPage-BQGAxF5y.js",
          "assets/SettingsPage-BR3YGcfu.js",
          "assets/TryPage-B2XXRud1.js",
          "assets/PricingPage-AJoXA81A.js",
          "assets/LegalPage-DoIWc69w.js",
          "assets/AdminPage-D6RDgJZt.js",
          "assets/GuideIndexPage-DW6XHDoM.js",
          "assets/GuidePage-hggJVG-3.js"
        ]
      }
    ],
    "nonAssetCallbacks": []
  },
  "contracts": {
    "preloadHelpers": [
      {
        "file": "assets/index-L0kQnXVX.js",
        "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
        "binding": "Ct",
        "sha256": "fb7f534f8d1036e71f700a4da058249714198ed0d1cda2ed8fb5048805d25a45",
        "prefix": {
          "binding": "yt",
          "sha256": "f00975e3e32e141b9fbdaf8a9719abc376922ffa6abd6d788db50d6b4af9976f"
        },
        "exports": [],
        "calls": [
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 402775,
            "sha256": "6b942ab1082d6355cff60b1ac7ffaa5255cfbbc2f050f37c29ff2af00806d863"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 403769,
            "sha256": "aa5f129261aa86b79512f2087be92f3d9eba7c7bf2878e53f4e68939d3c7a6e4"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 403913,
            "sha256": "520b4e1adf790cd9de9d85594de4dd924cefac77530735f82ec017651753c431"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404053,
            "sha256": "7fe687251afbc19a70ec5a5215c9dd665cceec955221042fb093689fd467e055"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404172,
            "sha256": "534ce8f0311cf4b6fdb475fe180d89cf3ac39a34fada69d47919ab5afdedfefc"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404295,
            "sha256": "c805170d13e5a8a2dba79603ab8e777166abc4ca49f68e7f955ea842ca1b1e83"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404402,
            "sha256": "09a96043af24a27b8c98c68df56dc7ea833338c2ecf62ace94ca14754a04708e"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404528,
            "sha256": "cf84ab596abe756d9598f2c57665553dca5c22757c0d58704d06a33a0fbb128c"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404634,
            "sha256": "a3c293698fdd588f46385033224ab41c4e7ace53e3e3b5df4aaa645a1a7881ed"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404758,
            "sha256": "10a828fc4ebde6673c75972f77a20974db1c659f10e978ac5f3affab014d35cc"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 404919,
            "sha256": "7ffd4e80df6f5302c59cc3f1245a71581fb76c6f2176e99d7f92162ad9d4d3af"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405071,
            "sha256": "4127b2558003aaad4eba5c6145be13007b0f55db74223e3419b7645bb63ccdee"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405220,
            "sha256": "d2b78957cab92961abd5d45f71326f6072eafa9bbb792ad1c4695c0ee2875544"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405410,
            "sha256": "8b4e348721ddc74ec53ad6b91c643bd1a5701a5ddbd9b1c66bb09f3ca471c1ff"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405561,
            "sha256": "fa7a868bca30a9b88394a931a024fba39e5c41c907b306421299a15f1ecc741c"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405694,
            "sha256": "2bbebfb04f4572f83c47db08f127a05fc0c1714da309d0fecf5a2767691c06d0"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405834,
            "sha256": "5ca50f0a9d7aa49e8c2a8aff1aa1326fb9b41ef008d84a50d1ba8fed1f149e67"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 405986,
            "sha256": "fa3d782efc5a0cc7a7d1fd4ab731379e43359839714519a7234a95311d7fb85f"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406086,
            "sha256": "83fc3fc07a202d63e201b745d805e28e0ae240ff377d2ca01fa06c3d6a463eec"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406181,
            "sha256": "22daecf61b14989c3cf32ec08404053205a6bb0af3542349e96b7a856a2af29e"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406321,
            "sha256": "fc62637bea09a799c9f20e15e6a9b693324c32d1afc917992d123d45fad5434f"
          },
          {
            "file": "assets/index-L0kQnXVX.js",
            "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
            "start": 406421,
            "sha256": "96eec385511ad7deb86bd82f715363b26eef73bb9e0d6a77e5795a65c8fea322"
          }
        ]
      },
      {
        "file": "assets/index-8Esr4PcV.js",
        "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
        "binding": "P",
        "sha256": "03c1d6508bcaeeedea1c6075ddeb840a74e24d57838b72bf7e96c7418cd2b497",
        "prefix": {
          "binding": "pt",
          "sha256": "524ab5448c5249157505460e22108612e23936242f2a1797f5b9d802dc72b4da"
        },
        "exports": [],
        "calls": [
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 300698,
            "sha256": "c987a604bc57a2bd551e8d8cf269edb622758be52dab2d541664d136a3be93a9"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 301708,
            "sha256": "75ca65c656a40ed013c72a48f205c189406d7c5482d3c7d77d223aceb6a5a2db"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 301863,
            "sha256": "f1363ead77dc5726b79a338c4c0d83113ba89b585404283c538b2e9cc028b1a3"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302017,
            "sha256": "aecc6b5ed6c3be054b4b7024dd0585d62aef3fa10edb0e76840a1c0241a4ae30"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302146,
            "sha256": "94bf09839b47534cf6e3d94c1c7b1f7e29e3816fbce71f120e3cc1267b983626"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302282,
            "sha256": "f08897deb07872032ab7d6d51c051ecfa9abd161a989b10cea3e227a2ecd84ef"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302395,
            "sha256": "95d5d22cd41f64e5c6f90bfe2272ce89b8c47bd5412d4ce7f0ddf6ebe137157c"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302533,
            "sha256": "c0b1aad59a60e64380e6cc207ab10e70d133de638ddbe962e24eb77d21b1d6e9"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302660,
            "sha256": "6acbc13a8021d0648ebfbe05535c7a77fbe5a8b84a717a8cb2ee443bd4a3ec3f"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302796,
            "sha256": "fba70345d6a739477a29eecf7d291f52c0949091592c3dd9db77045159d0f9d0"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 302981,
            "sha256": "6ea34543d84797e24149f49f33780e70ecbb80b8931fef9b6f915ce810cad9ed"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 303153,
            "sha256": "36f2163f2aa31d83ac57ff173ceb54467976d95f0b3d0263af1017a107dc5a78"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 303326,
            "sha256": "3004aee6b71b9cd9c82d687b95a17ef1554c4c44e7327d8e74a9e4321a49d523"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 303543,
            "sha256": "d78b36ec9440b201363ea3c9c913d3fc6c96ab522a810def498a8095d84712db"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 303718,
            "sha256": "0081cb439d686f3af70a6b74fecb79137d798eadada74c4f243142d549417bc7"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 303874,
            "sha256": "8765e5c6a676a22799cf6b90688565ce4ca086e35c24fd1f1fd639ce3c2c231a"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 304031,
            "sha256": "305ebdce6149cbb4a23201f926bbffbd189305dd51c3792c9abaad3cbf8721e7"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 304207,
            "sha256": "cd5c65e2fd46614a9425b01ea937c6c78a6a545a6bdbec6f784af2e032ff4785"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 304342,
            "sha256": "dc01773a68800134bdc384aa4144553af0371a1ddc99b78a7bb61a1722ab8aac"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 304451,
            "sha256": "a7b9bde1dc6996d0499818a76891989b405e3b2ebd228e052501a17d2480778c"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 304608,
            "sha256": "617c713353023cfc3a8fce99e2bde8e48548991c4f3789a5bdd54bd1366cf594"
          },
          {
            "file": "assets/index-8Esr4PcV.js",
            "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
            "start": 304717,
            "sha256": "b2b00d7142a4cbac6556df230ffe0352afc0e9d1002af62569069d59c2895892"
          }
        ]
      },
      {
        "file": "assets/react-BHba6GXo.js",
        "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
        "binding": "C",
        "sha256": "ec49373776311b7e7696eaf2e72f8e0d2dba55a6418b46c37cd72a1fc09de05f",
        "prefix": {
          "binding": "re",
          "sha256": "d3a522be53ec5dddc880d9b087801a890a2b3e274ef7410bd825982ff84849ca"
        },
        "exports": [
          "n"
        ],
        "calls": [
          {
            "file": "assets/CourseCreate-BNDhLQ0X.js",
            "fileSha256": "18af4bf3893927a6f140d64c022311b538ac3912fe1b29e688b21c49aefc4963",
            "start": 517,
            "sha256": "af34dd79502fee3f518d905a9856a01fb7521e47ab9133c4a37e19d879296d9e"
          },
          {
            "file": "assets/CourseOrdering-DcXfef5E.js",
            "fileSha256": "417cd58b9ca261655b2d5a7b33c8895be3cb204f7b9cc6677eb5edaf93ec6baa",
            "start": 872,
            "sha256": "aa0867655a17d5ab2014e99f9be70ef3315a9798b4c6c3c820bfc384f109fc98"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 66701,
            "sha256": "37457aa0ef74c6cdd575d877dc30766f0be9c0aedb5cd8d3906b48a8998e2b86"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 67665,
            "sha256": "d9c32d4a6ef5b9b040066223ca4eaaa4b5d8703ebb32e2dbf0f56242906688cc"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 67736,
            "sha256": "989a5ff49b2bcdb5e0eb45f0b7eb402eea24c9410010d253a0404d17553cc028"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 67799,
            "sha256": "be34ad5decd7068c197747c4c7b99064a53f3e12b99c3070de8d9474189624ae"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 67871,
            "sha256": "fe8f5c88dd817002fc7da51892ce0dc477f3b1487ed3e499a6bf63baed0be259"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 67947,
            "sha256": "acf8330ef953e3bb1f9e1f21eee526593319207a492511588ae93108276a4a27"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68012,
            "sha256": "2f87bac02a58f9567a83486809eeab0e1e4d9115ecabe6c97f0b39468aa6c258"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68085,
            "sha256": "0d4b2ae2fdac7931ff802b72156bb9eeb5295277ace8e36a51656cc09c8dcf47"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68156,
            "sha256": "cd6fa6d5ffdba0aae66762cd825b6cdda0768638fced9c12334da5cf489232f6"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68230,
            "sha256": "b89aa074d35be38adfd04ab2991ed41e72ee2958409e79394ac818f3eb489bf2"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68300,
            "sha256": "ccb13695c0bab25c488dcd69c18e5c24536fadd32fb7e09ffcf1a6c84963a403"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68369,
            "sha256": "5b2053a9b61896c77398d7d1da9bc099f52a29b7f0d2810b793639ea6559707c"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68439,
            "sha256": "9983761b0299f29c45888d5cd4fff9b9c727296e37737a32448ffc4bedc0afbf"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68532,
            "sha256": "d261f65ef7a5ab80d5007da6f74de000706de4cc9539b22362b0d0de6619f39b"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68613,
            "sha256": "5b5779489874d50e34075392fd5afc85e60b04dd788c800a05f860d4871ad140"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68687,
            "sha256": "16db198518fc262b73f63e878a64b87f23de9d27faa5ecf9a2fb8d20831dd87b"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68753,
            "sha256": "9abdbaec865ee4b05a6d21f5c8f0e0be2f41f8c93d898f4c4e6c0cb10d323b8b"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68832,
            "sha256": "d13cd56f98c7f7c80dee0e71ec2031a078bb354e220f231506444e800068bb2e"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68896,
            "sha256": "b98b3a1b7065a241849a6c2e976db835dca227ae243e6ba7cfc6319c3f069cd5"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 68959,
            "sha256": "5bbe4726df0eb472440f07a4d8e2631daffce2855d977298d5c0dc2fe2b55be7"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 69022,
            "sha256": "cf64725d0f8ea9c8e2be89975d534d7ab9fa6dbca0981a9a7c7f8c4142fcc125"
          },
          {
            "file": "assets/LegacyApp-C9vYlHDs.js",
            "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
            "start": 69090,
            "sha256": "d32781164a13af338205a019d2bcf55b2d2f57753eaced715ca5065034a63b1a"
          },
          {
            "file": "assets/LibraryActions-DfwJvRiK.js",
            "fileSha256": "317d2ad98d7551f5b490b676a17c520878179bc06eafe388e6f3406c02826d34",
            "start": 357,
            "sha256": "13e09fb589598220cde5d9092464af8061b33c7397f07148b54ab5bd0432c7c8"
          },
          {
            "file": "assets/LibraryActions-DfwJvRiK.js",
            "fileSha256": "317d2ad98d7551f5b490b676a17c520878179bc06eafe388e6f3406c02826d34",
            "start": 6505,
            "sha256": "ace94eefcbfa5dd646a0eaf93a6b9d6fb1f99a3ede6a88e982fa9dcb5cce239c"
          },
          {
            "file": "assets/SharedCourseControls-BT6m1uY1.js",
            "fileSha256": "1283264f320ec48271afa271c598bfbfd32975552a16aff547007da5f1e6a49b",
            "start": 3999,
            "sha256": "bddcb5718160dda95ecfb412e65606c10ed942003d4489a735f46457900e867e"
          },
          {
            "file": "assets/SharedCourseInteraction-IiciQGTV.js",
            "fileSha256": "37c95aa2e8fd5f333b14704e03f98b6a5d1336288bd4e7680fe3645489208249",
            "start": 4310,
            "sha256": "d9672d85b25b8193a509420b1fb80ec3013effdcc2aef80a7dab8f0d2705dd04"
          },
          {
            "file": "assets/SharedCourseInteraction-IiciQGTV.js",
            "fileSha256": "37c95aa2e8fd5f333b14704e03f98b6a5d1336288bd4e7680fe3645489208249",
            "start": 4403,
            "sha256": "01bb6c2eb7c7187681cf9042fcc0767e6330a2cbca28e6e55a3b064b537a58ce"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 1725,
            "sha256": "4c8b06e5819e2e9103ae078cf85e4205484062fb6e24524a67b0aedaeae87169"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 1954,
            "sha256": "c21f2b2fa436ad006fc632e37afd6340a369b9ea83c12ed050d8c804c87d20db"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 2174,
            "sha256": "6f84145c425592e9aee80430598a0391954af5ac1b484020a4df1e9c45f4f19f"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 2400,
            "sha256": "63d83a352369353ca4d2dff431ff5b25a3cecd8d5110b2e6007f443951768746"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 2614,
            "sha256": "bb2e8621c7ac82d975c9447f695c50ea2136b053c95b6c6d3ff51d99094394ad"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 5583,
            "sha256": "240fb9aea5d747a1fea810d46b8eedf9e68ce16f473ab0c890a89bdf6c34a672"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 8064,
            "sha256": "76dee091b9078c8596efba1750c429795ce83101fcec4591632c0ba37aa061fc"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 11510,
            "sha256": "6f97e5f86f27163f3779f011566badc78f63e0e24f56bbf83c4eab3b9c20e811"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 15055,
            "sha256": "331f6b12d162a15793834edad8ad32525ddf0c596127b1c12f7146f82b11665f"
          },
          {
            "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
            "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
            "start": 17084,
            "sha256": "6c9dd5918dc171847007b0cb947d65c4ca57cbedf1a12ed593d13b64b4733c0a"
          },
          {
            "file": "assets/course-drag-instructions-B7mfrGsc.js",
            "fileSha256": "c6e3cee93c42c27dccb543d1123707e5096ba03bfbf63d16cedcbb645ba5ab02",
            "start": 2466,
            "sha256": "9a3338db4c0959c71678ccedf32a6a17c2557c0d5d69b7824877c36d1b284a7e"
          },
          {
            "file": "assets/index-DLvgl0U9.js",
            "fileSha256": "c2d16d80597cba6faa1cb0ba5e844c004ebc7fd6372292fb5ef85d6481d27d40",
            "start": 314,
            "sha256": "0a53f22dc9754adf668840595c0fbc215ef0e8d530f3dd4aede46870bf322cca"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 245540,
            "sha256": "585d63cde22d8ec7fb3be4d296048f6b14537cdd4a8e4abb41e5e0c777516bc6"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 245636,
            "sha256": "a525b7b05e39c7ca0df08746bf5d4c47d38218d8a85f3040550321b7c8f240a9"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 245750,
            "sha256": "a525b7b05e39c7ca0df08746bf5d4c47d38218d8a85f3040550321b7c8f240a9"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 245864,
            "sha256": "a525b7b05e39c7ca0df08746bf5d4c47d38218d8a85f3040550321b7c8f240a9"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 245978,
            "sha256": "3ff13fc66a9fc3e18074ed309a150ab337a901b4db55ab44e0190f080fd348ff"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246080,
            "sha256": "3ff13fc66a9fc3e18074ed309a150ab337a901b4db55ab44e0190f080fd348ff"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246182,
            "sha256": "3ff13fc66a9fc3e18074ed309a150ab337a901b4db55ab44e0190f080fd348ff"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246286,
            "sha256": "7374d3b7f04671c6384bba6e67067a7c4dc6483174ce488c5df1a3ca907417f4"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246388,
            "sha256": "9a278bc64fa07af7dbfe67007ccb2d729f2f2e1b2b4b777c667c9129a4a4abce"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246497,
            "sha256": "ce48e0cf771a2091265be44507da177759f3122caea652a7cfcf9bf171987f72"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246602,
            "sha256": "1adb347ba1f6983be15981ab6e0137967e0ae3ff01dd3af9997e65239da91772"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246701,
            "sha256": "1adb347ba1f6983be15981ab6e0137967e0ae3ff01dd3af9997e65239da91772"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246798,
            "sha256": "1adb347ba1f6983be15981ab6e0137967e0ae3ff01dd3af9997e65239da91772"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 246897,
            "sha256": "8169dacfc00b6fd197598cc44ddf6761eb3b4bdd73473ed4d9e107c025914be7"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247004,
            "sha256": "74c8dd949a3a2ae4c6b43115720ee34667b11f8dcbcfad29ae160017c4774df5"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247106,
            "sha256": "4736c158acad0300d5eabfd887428e30a62b34e7dac7cc30b894bcd83dda7c26"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247216,
            "sha256": "9547b23b8d5196583439d034b9a0b57317e84511df9327dd6799fd87af67ea1d"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247325,
            "sha256": "bd5155854dc28df9bbbcd85feedeef3b611c03863d0a23f9a85742b0d7352559"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247426,
            "sha256": "886479ed80f3f872fe61cbdbf7c929e4c99798d926d7241a91e46d96cc9bcf6f"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247529,
            "sha256": "0db56a1864e531cc9456e2b5f408f53d4b87dc52c41b6be91e4abd974b6ef4f0"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247631,
            "sha256": "f6afc61a7c2cd6af8ff19af2be493464cd013f1db58355bbccbc24fd2590b4df"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247732,
            "sha256": "33b84773f32cafb8412202ffd520f944bcc5e47fdef27bb241931a4f298e70d1"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247831,
            "sha256": "f4d12fac2d1ca21e01b1e414110610340e6bfa4f622be2edf40627eaf98bc6eb"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 247956,
            "sha256": "9bca6f9677b1fc5eb8161f63dc249860f04c3fb044890decb5b322eb042c518b"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248057,
            "sha256": "9bca6f9677b1fc5eb8161f63dc249860f04c3fb044890decb5b322eb042c518b"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248158,
            "sha256": "9bca6f9677b1fc5eb8161f63dc249860f04c3fb044890decb5b322eb042c518b"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248259,
            "sha256": "9bca6f9677b1fc5eb8161f63dc249860f04c3fb044890decb5b322eb042c518b"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248358,
            "sha256": "8f0cc8a2db0f940d1759a6e61aeff9550969972f323d07eee7912abbd54e8ceb"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248459,
            "sha256": "0a1282c44d28dc1e75887472433044d1b0b00e64ac1fbfcb69a60186eee304bf"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248557,
            "sha256": "78de0a765040eb792bf04c943460329092e32bc046a1bceb5e6645758c4aac9b"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248648,
            "sha256": "eba2fbfa49ea69d270db70beb7ac41db13c351371537ed7b3e97f830c8da8fcf"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248762,
            "sha256": "facb48bd2dec89117cbf9bfa4babb7683f2f0cc5b09fff5b1b862ef9b11e074d"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248873,
            "sha256": "11580baf8977fb3fed827e0a01a1e76fe586f123176196dc763d30706c76a54f"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 248980,
            "sha256": "2d895c986f8c2d28da33cb9dbc5a9542323e680a890b11ebbb5d5299edd4247f"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 249100,
            "sha256": "2d895c986f8c2d28da33cb9dbc5a9542323e680a890b11ebbb5d5299edd4247f"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 249218,
            "sha256": "29f6b9d568d381db8433acf56900bfc615a512cf19ffd548e30f62badde708fe"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 249337,
            "sha256": "253e5c61d29d336580c6f9e9a3e9941167da32c3f0a35ed31a147b2a57b487d6"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 249453,
            "sha256": "4a8997a6ce238baa0298cca1c335623b7a3c4dd83ca39d847a2bdac824d0e16b"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 249562,
            "sha256": "e68d13d1219bc704958c0a02aec5f492f42b55184bcfed0bef2c547f99a8b569"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 249671,
            "sha256": "1ecd926a4a3136fa6fa9b1da477a168eb791fd69333c4828a99d58b7658a899e"
          },
          {
            "file": "assets/react-BHba6GXo.js",
            "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
            "start": 249785,
            "sha256": "d60d7e1bbc15c7c29b012611fe1f96c85e144aa6fbbd6b7a667c86ba2ed87d88"
          }
        ]
      },
      {
        "file": "assets/react-Dl-JqxnC.js",
        "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
        "binding": "C",
        "sha256": "ec49373776311b7e7696eaf2e72f8e0d2dba55a6418b46c37cd72a1fc09de05f",
        "prefix": {
          "binding": "re",
          "sha256": "d3a522be53ec5dddc880d9b087801a890a2b3e274ef7410bd825982ff84849ca"
        },
        "exports": [
          "n"
        ],
        "calls": [
          {
            "file": "assets/CourseCreate-BgzOwGAS.js",
            "fileSha256": "21bbd206332b3fddad2b7aec8a1db75266503935f59a580c07a4a68cdc3ed64c",
            "start": 517,
            "sha256": "fcbaafa3442bcf0219ae68bd7548e6c6dbb6c64f2c1f78b5202263b9bfc9eb13"
          },
          {
            "file": "assets/CourseOrdering-tJl90r5n.js",
            "fileSha256": "06ac2bf0c51b15bd6e76e9f1cb4532e292950d83e6f1c1d8938510a047afdb48",
            "start": 872,
            "sha256": "aa0867655a17d5ab2014e99f9be70ef3315a9798b4c6c3c820bfc384f109fc98"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 66701,
            "sha256": "f09e6c2c73bff469ec5f214bd14fe366d9ae65857aeefc1c21d5b8643b2af926"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 67665,
            "sha256": "785e264edfa4f93ebbd9fb1d28ef283cef505de3515ab955cf347bc46b5b432b"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 67736,
            "sha256": "9d8f5a89936f86fef279f79b15f0f803fbfd63db4325db14e17f0e16255a09f4"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 67799,
            "sha256": "41f1cd1e07839c7e8571894d65b4967aa54aec81f7e80a85efae29b315d9508b"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 67871,
            "sha256": "a4ac571ad4b78a596e9d7031c529b777a70e685fa4b4bc9f371267df17089790"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 67947,
            "sha256": "8054a7d85516615d06958f1024f84cd7d45898b815c37e144ef4e08d4e2f0174"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68012,
            "sha256": "59fcfb3472e6f16a7eaa15bbc47d103277233d07d89683f20e246cf0a1530bc4"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68085,
            "sha256": "56838f0378a400e25fdac1367ff672a3d0840b9daf7d5eb946fbf079bc3d3eb8"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68156,
            "sha256": "7c4059b16681a5b7c1e5c88e0476cb830df7e0d19622ead8e22ae7c9b67ed6a5"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68230,
            "sha256": "328c8b37382cc4c783527736c88cdf32a3a6320e9922fec5e409f6092e607d0f"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68300,
            "sha256": "583ca63c3086bbcad4c6356f0a8c503f14373f9a3cf7a74ae49b10d3be7d4aab"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68369,
            "sha256": "03eb39b0818db943aa864ce7915936fea3baa3c1fb03fbbcc9a5be302eaf6878"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68439,
            "sha256": "9e678e1acd19951fcdc34394831fa7603bc32145dc33aac0b4333426085a6a90"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68532,
            "sha256": "c4786b451bfbdcbd8aac3c26b1a3359d7455d4fee4c093d84d1f0e7b5410a91b"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68613,
            "sha256": "589a7249e3531177c34268136f3041734f550f39f0d83684622545ace897cf2f"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68687,
            "sha256": "8971f2a458dde32431f34cc18ae0784ee507202dbd4173d41bb0d8b64473c1ef"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68753,
            "sha256": "c82aa9a6495d0a609aeb79d70a2ae48cb31ab091ec9b3032d236ebb4b18ff0ef"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68832,
            "sha256": "6aedc95391e3da642cf992ee78cf42b875be17049ae3d86ccd98537504a159a8"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68896,
            "sha256": "44a4477e6edbbb351ee618bdddb5f38dc38e6afe7114850a397c0fabf7e37418"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 68959,
            "sha256": "ac60d27ce89e3eb233bd1a53ecb44c2388789f0ea56e76809db1c2a5b370b394"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 69022,
            "sha256": "623c864bfa9b7ef4b0a8ad682618c77e97dcdc4a013e19c54553aa95178d0568"
          },
          {
            "file": "assets/LegacyApp-DGxxvzwK.js",
            "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
            "start": 69090,
            "sha256": "a696c58b8a1abf687d5829547b35427a0e5798df2ae6c96cf17cb6d0699eaf9a"
          },
          {
            "file": "assets/LibraryActions-ViIO2Uid.js",
            "fileSha256": "7a18a9d9f5dcd9a9048065403c54af838bb48955b6f94bcfde9f8c21339d12ed",
            "start": 357,
            "sha256": "d80b0b4b1730c3b9d275f8739ad7dfe8de24a72806a9232d8740f83225372f03"
          },
          {
            "file": "assets/LibraryActions-ViIO2Uid.js",
            "fileSha256": "7a18a9d9f5dcd9a9048065403c54af838bb48955b6f94bcfde9f8c21339d12ed",
            "start": 6505,
            "sha256": "ac9358f07766418c47c36d476e5bf78acbfd19ef0af1f7c7926d36c640447447"
          },
          {
            "file": "assets/SharedCourseControls-Cymtqjo_.js",
            "fileSha256": "08a0f1a5949e8cf32d57e2924e37157f5270b901b57cf6b88c6e5ef0290e4293",
            "start": 4030,
            "sha256": "90aa44239356dcb3fa2593731d3ae7bce3e80d70643b5e915d9befc926eb1da2"
          },
          {
            "file": "assets/SharedCourseInteraction-D4cWIu27.js",
            "fileSha256": "d29748e3690846a05b3f9d9922cb97aaae2f792d647c16a9b80be9b3a7027d00",
            "start": 4547,
            "sha256": "7b1eb920f58a998b45ece31d3e1a2b254222bb5b024cf764b545883e7239d9f4"
          },
          {
            "file": "assets/SharedCourseInteraction-D4cWIu27.js",
            "fileSha256": "d29748e3690846a05b3f9d9922cb97aaae2f792d647c16a9b80be9b3a7027d00",
            "start": 4640,
            "sha256": "5ea16740aa4623ff1e1fe4837195ab0ac8f12fefc907cd9fecb207041f29efa9"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 1725,
            "sha256": "23010f899af93244fea692b785f4c171e8927d01dad7287623d455feb01eca9a"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 1954,
            "sha256": "bdd76eb7b8025cad7f9cbcae6cac5cef29809c7b5132856a27c12b6656d399a8"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 2174,
            "sha256": "524024f660c94239dfdcefde80a6e95aaaa662e48f540c0cf18052b24a3ad012"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 2400,
            "sha256": "3192c417e5c8d37b1e6eb37245f30716c657afb6b033368a1e281fde70893496"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 2614,
            "sha256": "f77cb3cee1cb365bb8d39c1cfdeb06411672efe203eeebddec8fd0d5114bbe10"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 5583,
            "sha256": "44988a473aad49a2d3a952dd37cdd08595e1b739fc9bf3d517ec655dd3641570"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 8064,
            "sha256": "76dee091b9078c8596efba1750c429795ce83101fcec4591632c0ba37aa061fc"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 11510,
            "sha256": "c2e7940f902e83c253039b3f3d0e81e091cadd292ab8f03fff37d7c59497e86d"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 15055,
            "sha256": "718eb0bf56a52dd8be89ece24aab51fe6e360d94a57806b8960062342a70fc5a"
          },
          {
            "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
            "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
            "start": 17084,
            "sha256": "6c9dd5918dc171847007b0cb947d65c4ca57cbedf1a12ed593d13b64b4733c0a"
          },
          {
            "file": "assets/course-drag-instructions-CVb8nGre.js",
            "fileSha256": "b0cd0ff070c62cc53f1eba4970743cbd9548100a5e470966dd2c6e805bf81256",
            "start": 2466,
            "sha256": "cf39463fabd1ee3eff79f85de6e039434773316f72e0aa8d7e17bc1a063b0c4b"
          },
          {
            "file": "assets/index-aRfY-gxu.js",
            "fileSha256": "7ac4fc216409473c9cf2a106ba8ea84645331c8999bf41c24f97b6373cc26f16",
            "start": 314,
            "sha256": "0a53f22dc9754adf668840595c0fbc215ef0e8d530f3dd4aede46870bf322cca"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 245540,
            "sha256": "a5558679abafd87146708c94cb194d8567d1cc0888dc6ef87b393b98593c51d4"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 245636,
            "sha256": "7858861136a00451f6b165b1537a7c4e58725f24c2ba2fcd1965ac04ea9a3ad4"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 245750,
            "sha256": "7858861136a00451f6b165b1537a7c4e58725f24c2ba2fcd1965ac04ea9a3ad4"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 245864,
            "sha256": "7858861136a00451f6b165b1537a7c4e58725f24c2ba2fcd1965ac04ea9a3ad4"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 245978,
            "sha256": "a1aece1edcd0510f961ddf898d790f9d8cc32b0667cd8399879a986df58ee15c"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246080,
            "sha256": "a1aece1edcd0510f961ddf898d790f9d8cc32b0667cd8399879a986df58ee15c"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246182,
            "sha256": "a1aece1edcd0510f961ddf898d790f9d8cc32b0667cd8399879a986df58ee15c"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246286,
            "sha256": "4ca3970b72efe630f0568629afa961ef72fc19f35290106d597facceb5ecf113"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246388,
            "sha256": "19ddd072419ec8ea72edfc60ae5c3328a7d5ed345b93a83e567a64b4ced78f8e"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246497,
            "sha256": "b7e006f45c03212383fdf8f5e5aa923bb1312214dda182b9d536c3e55a33bad7"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246602,
            "sha256": "a00c787e48b4747955ff879b6e55e09169ecc5ffad9f5fcc449f48a0880aa208"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246701,
            "sha256": "a00c787e48b4747955ff879b6e55e09169ecc5ffad9f5fcc449f48a0880aa208"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246798,
            "sha256": "a00c787e48b4747955ff879b6e55e09169ecc5ffad9f5fcc449f48a0880aa208"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 246897,
            "sha256": "152698501646709a35b9c8e2375db38396418979fd84a4674471c7c95245dd9b"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247004,
            "sha256": "0e7ff69fa4d54a3e4aab88f97109f18ad0282111efe1980e4e19a8874b0dd531"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247106,
            "sha256": "7d788a0e3d539116974add60f18b7e502fd8c1845ba52f78d54f2bafee8c2418"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247216,
            "sha256": "b41865f3e6408811779995f503c0ddafd0740e8dae5785297b9b8c9b4f32d000"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247325,
            "sha256": "bdb775f2cbe6b2793530833c55d86194327c78bd6b1455cf5fb278bafeee4edf"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247426,
            "sha256": "9200c0cb1b56f3d5f776a87200abf43fa2d5aef3fa38c9ddbec0bd4343004b82"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247529,
            "sha256": "dab398519e30d36b14406acc8729b6512ed31a1562da01a7db112b2b14a8d7c8"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247631,
            "sha256": "22145463c0f544ab293ea74a72b7c8e578a6f126df5be4d2463f58e72006df62"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247732,
            "sha256": "e324375572885fa4c8681c8e7773516b9d3935a1ebe9e74c293f557075f82603"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247831,
            "sha256": "fd9c870dc0d6824d2f9926c2a5dadbda774a69f61943eeebd291b27ab7af4be9"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 247956,
            "sha256": "895461175a344bb2b34e8a7191a68bae181c3e75345ff2f7c6f9543dce2a6989"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248057,
            "sha256": "895461175a344bb2b34e8a7191a68bae181c3e75345ff2f7c6f9543dce2a6989"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248158,
            "sha256": "895461175a344bb2b34e8a7191a68bae181c3e75345ff2f7c6f9543dce2a6989"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248259,
            "sha256": "895461175a344bb2b34e8a7191a68bae181c3e75345ff2f7c6f9543dce2a6989"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248358,
            "sha256": "36cd5ef056f9c6add540bf9e4e7d1700e892f74a6c27375ff8ca15cd9833af08"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248459,
            "sha256": "b9102a6ba6eeeec394eecae95548c4a1ee51e2f14bda60568f2ff213573c01f1"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248557,
            "sha256": "0bc9207c51e65603f3e2fd00e3e70c5215feb480670c64aefe56e5c53f3c7cfd"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248648,
            "sha256": "fddab29944278205f918532e77eb5d7bc9b9885adc3aaaabb7272fb0c8879f5f"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248762,
            "sha256": "9c8b3ac2979c1c386855e7d8ad89cea2f256584f82dcfe71d3476883e022f359"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248873,
            "sha256": "0230aa0897a94a9a8e91aa61135156b19b30767102da624aa9677026ad940971"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 248980,
            "sha256": "e294e5b9daecbe8909fd26bb13284004ee71233b3fa35193807c9a6a994ee55f"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 249100,
            "sha256": "e294e5b9daecbe8909fd26bb13284004ee71233b3fa35193807c9a6a994ee55f"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 249218,
            "sha256": "166fa772a3cdc7dcffbe8f5688878969252c59dba56856471ec44702d448c9fc"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 249337,
            "sha256": "97091e41320856c3dd1c68b056b2d368cbab5e0ad9785f038a89becd68e230ed"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 249453,
            "sha256": "c2587159a0232ffc6e859d14de1bba2efd0966fc96481fb0edfb2c76fc273737"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 249562,
            "sha256": "5c2fab80cb5077b77dc5698a8cc42014c33da698c707e5cef960c7673b9b35a6"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 249671,
            "sha256": "e1efd544bb11be488ed3580d908a24f1185807f78bad8335a6fc6f1ef70fec5d"
          },
          {
            "file": "assets/react-Dl-JqxnC.js",
            "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
            "start": 249785,
            "sha256": "9c54fe85a4c8d4aa00860f4f97e76dd812d27778115473b3d03c86e9d761451f"
          }
        ]
      },
      {
        "file": "assets/index-C33o2ocB.js",
        "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
        "binding": "P",
        "sha256": "03c1d6508bcaeeedea1c6075ddeb840a74e24d57838b72bf7e96c7418cd2b497",
        "prefix": {
          "binding": "pt",
          "sha256": "524ab5448c5249157505460e22108612e23936242f2a1797f5b9d802dc72b4da"
        },
        "exports": [],
        "calls": [
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 300698,
            "sha256": "355d90690d4c37a73df43c5685173013c2ec3bf2d42932cadc019a7b0131ad76"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 301708,
            "sha256": "74390bccd6c54f10bff0c37069dddff003c318f3b093dbbc19955ea644bafa64"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 301863,
            "sha256": "77ca5f416048f64a379abf5168ffd56bde7c306a1b9f4929ac18443b2f7eaf1a"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302017,
            "sha256": "c799510455b9e0d250cc7dca786183bb4ad8a84f5cc091c4af1b9a15849b6759"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302146,
            "sha256": "c772c686fe44ffe0082ed48ca75739758f544fe75597d422c8b2a8211a36b990"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302282,
            "sha256": "f08897deb07872032ab7d6d51c051ecfa9abd161a989b10cea3e227a2ecd84ef"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302395,
            "sha256": "8010ae6565c9366ad79f6c7961f4e6b8d0d067efa11f0f32db4ff7f6188309bb"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302533,
            "sha256": "8ec5f04bdd33aec126b3e517dd5e41439115c745c89bee8c568e28c871ce46f2"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302660,
            "sha256": "1be92ff2bf2c94c73e28eb2c1553b2cd6e63bb626af2139c2a188134f1e6139b"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302796,
            "sha256": "4a343e2bfa775401324cb9efb1b421e402199207a5e80afd149a3340bed9e71e"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 302981,
            "sha256": "f36a729f015ce350a2bf593c3cf312e43726117519efa3fae9bddf01260fc71c"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 303153,
            "sha256": "ddea79301e3d51bf43b7ad873d9fe8e14dab37a8034b699cc3d3dd56a1b1b1c2"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 303326,
            "sha256": "493615411f37a34bffd66a5f90731121942f250c021dabe15ff49edd03dab923"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 303543,
            "sha256": "f6b50a3ef020a6097f290488b86c2221a7b251580b0a1fccbdbe9c6d6b9bb3d1"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 303718,
            "sha256": "4d1c1248ff271d8d2d56a38f9ff2465a45a06d505e6bfbdc565709a521219ac6"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 303874,
            "sha256": "fc65ffef7be04d3a587abf7e2df0f20709355d1c8ff66cdec51680b864ec7e53"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 304031,
            "sha256": "cb545a2c1d5bdcd37f6ad1cb5fdc57a34d8feea06aa1951baacd918689336ed6"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 304207,
            "sha256": "880102f84289348ff5183b01a2da297009019ff8f36d481522fa771b9d01c3bf"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 304342,
            "sha256": "0d543e8f8a3945a8d389c02ae0b8b98dd9d1972e5081001b6aad8303efb55869"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 304451,
            "sha256": "bea1ed91daae58c6ee162be6d9f546cfdf07c5171fcd4264a514abd9bdf151bb"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 304608,
            "sha256": "5563079702d8d659c28e44f3e0487f5c682f9661c39466938217eb59ed0b3762"
          },
          {
            "file": "assets/index-C33o2ocB.js",
            "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
            "start": 304717,
            "sha256": "ad33cc4056198792977fe6dac6d8d86711244fefc501b5b9a6d84c27db6c288c"
          }
        ]
      },
      {
        "file": "assets/index-BfVsDD2d.js",
        "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
        "binding": "N",
        "sha256": "c2e3b738491dd219258c48a3cfd7cf3dd7af573c7338a7f3dfb9f49afb1207f1",
        "prefix": {
          "binding": "pt",
          "sha256": "524ab5448c5249157505460e22108612e23936242f2a1797f5b9d802dc72b4da"
        },
        "exports": [],
        "calls": [
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 300699,
            "sha256": "893692834bb5567e169be2b711b94690d050d880fe8e20568a4b021e098ee7e6"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 301709,
            "sha256": "cfea18602927d644d32bcdc4aba606ad4fee41eae8cb6e863b74eb6c4a28a85f"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 301864,
            "sha256": "cd185883f9d0f2ce2d8bbf457f488cf2f9c39049bd930c438e24ebd988c73710"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302018,
            "sha256": "c17eabb92afd08afd342e3c0c069e1dd6a2c147e6ebfed5b00bdb56c69c6dce1"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302147,
            "sha256": "976dc8fead039302205b8c13c1338d3892237395b53649df0ae3149e424bad8e"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302283,
            "sha256": "2d62a33f40c3eece8c099af5a6cfd79d40ca57c47e0d4667fa6224f59aa8db2e"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302396,
            "sha256": "07b4eeeefd605d54e5c4a57afd5883853fd7e0593a3203f6d3f9fc18acbd4c1f"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302534,
            "sha256": "9748fb56d2072fd29023fad484c5cd008e9b8199dd7640562696e46e904ebc13"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302661,
            "sha256": "e9ac4344d20988d994525f2dca97937935ddee82bed8992bdf12ac02cb21fadb"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302797,
            "sha256": "0cbc9c4251cfcdc7c5cfd64c37186ad0cf1e02ecca45d7497478552032e3058b"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 302982,
            "sha256": "469552cbf48ba2439af5ef724da34dab9e2f01fd4aef7df6fa933f27ee983f14"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 303154,
            "sha256": "8f9016ef02311965558a1b071291bcebf898e59d7725aae11624d511de79c3a4"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 303327,
            "sha256": "35e0dd683d9882470ce796f877eec4ab376202eca31e5d72e826c48707a92435"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 303544,
            "sha256": "80d0143af8c9fa7a124b3983e4739e6c0172760db50f3efa2f39d25d8e6e8198"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 303719,
            "sha256": "b6b678bf8f4574d2fbda017098c668fbae39ce895efada516e2eb92d58aa9b01"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 303875,
            "sha256": "2704cdc9b34c08731bc561ceeeb3ec280b083eda67ff34f53686eadcfa02dbf8"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 304032,
            "sha256": "9113e6f49ca84b2f5a7aaa5fa3bc14712820b564b05ea0bd9fc1f5df9bd41fac"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 304208,
            "sha256": "6cf7649ef42109d07ff404e7ada9715377173805088cfb6c17cd05d64595899f"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 304343,
            "sha256": "46570bc7b0065329821e713780c7578c1b880cf60ee00182b0933c9a06a904e4"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 304452,
            "sha256": "d61c97cd4f51bc9a84a7d57cd6f54b4de86b5828af2e9ae17ecec8fe0c588524"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 304609,
            "sha256": "e8832fcbcfd562549f646aeeb59fe17887cdf6fd1239391362dabde9bced003f"
          },
          {
            "file": "assets/index-BfVsDD2d.js",
            "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
            "start": 304718,
            "sha256": "de2ee93317d58002c90490d28facc65c4335e13d788985e4d1be4bd127ee311f"
          }
        ]
      },
      {
        "file": "assets/react-Bx5klhp5.js",
        "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
        "binding": "C",
        "sha256": "ec49373776311b7e7696eaf2e72f8e0d2dba55a6418b46c37cd72a1fc09de05f",
        "prefix": {
          "binding": "re",
          "sha256": "d3a522be53ec5dddc880d9b087801a890a2b3e274ef7410bd825982ff84849ca"
        },
        "exports": [
          "n"
        ],
        "calls": [
          {
            "file": "assets/CourseCreate-233VzgHe.js",
            "fileSha256": "e956e588b65fd26b117e70eca247e4b272e6e4a73897a3ab041bb1ee8cd058e7",
            "start": 517,
            "sha256": "406851299891cf17031b6be4a27dac2c128ba3e37b32db6fcd42d7c5de2dae5e"
          },
          {
            "file": "assets/CourseOrdering-BHLdsQG-.js",
            "fileSha256": "f3796be31401f5121de217c85b5cfb2bf74d46428624e94fbbc9a1421aa65d13",
            "start": 872,
            "sha256": "aa0867655a17d5ab2014e99f9be70ef3315a9798b4c6c3c820bfc384f109fc98"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 66701,
            "sha256": "942022f90e2cdd9e43c3e52fa472e2c965e60263b0b083725687b1de7824b1b3"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 67665,
            "sha256": "0f7465adaf4c0fce3d13d1a349067366bf625d1db7834d03d1ba8e47066ce4ba"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 67736,
            "sha256": "8a272714be26ccba3b4384531b400928719c5c5fad2f2dae30fa2e44b95b0057"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 67799,
            "sha256": "ca321ec5b8b6f84c2bf4db7591cb4c7a37f68800681446c0ae587b8c46b7d654"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 67871,
            "sha256": "4ffcaed46bc15bf8cf8dca7b31ab305c0f35bcc0e38f890365c0a572a108a260"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 67947,
            "sha256": "148cd48a207936b2486d3eb11c85b1cec3e34370a1a260f2a8048c06673b482c"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68012,
            "sha256": "36f9afc5328e3acb056747f3272c3de8be5ffb655e2b37ab27f4c97c57108c2b"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68085,
            "sha256": "16898d2e325c90d62ccd0e87f9ee85c45ca87286b6da0a697687d8d39be9b65d"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68156,
            "sha256": "8f137f20d4a2b04af37ed20aee11cf893c74849ca0872c295519d58051f10726"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68230,
            "sha256": "dcb7d239e50e9b1cf07d86aaf81314921ed4254a6c2854491318f6d03ef84467"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68300,
            "sha256": "98a9faf51994be760a549d129fb0f334f94c66d451fb4d0b3970bbac95010d28"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68369,
            "sha256": "2a57850ef953146cb94ecea49210a7cfaba72d3725f70d05d4ee336d19ee511b"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68439,
            "sha256": "552ba4f0ff519d01affd16436725ae34af44bf38d1ca7233dcce70875ee913b3"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68532,
            "sha256": "80089e1833ac6d78b41aa1b18bdbe2f7bc9331401507bb973a7b7ec34b384f1b"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68613,
            "sha256": "ba21247125b7fa416e6885ed259ab4755426b3754efe4e2678b9f2e45ae7e3e5"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68687,
            "sha256": "d356f29d295e54ae833b52bd332b7d62e6cc26a024d15d89cb37d8fac68b6ba5"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68753,
            "sha256": "76d8489703df0ea2ae35aa533855c86f755cea05561eaf292dc076439ff770b2"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68832,
            "sha256": "6089970699eeb99cd07a7b600184ee410c2bd4408a83ac80fab3e5b2e166fee3"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68896,
            "sha256": "3c89ce8f64b58a90c0354ad068e68282e8ae49dc834ef4c4604a43b55cbaf174"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 68959,
            "sha256": "64fa49410f5f9818ede015b9930f709a158140d403f3b83b65fad9afe0b6b20f"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 69022,
            "sha256": "03c977326b3da37de869762d0c32fd559fbd9ef66633724f22c3a73f5e72aeb4"
          },
          {
            "file": "assets/LegacyApp-yOIt7eEo.js",
            "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
            "start": 69090,
            "sha256": "2e0d8d5a0e684d260d07ec00b97948557c94dfaac5d9f992cfe742fdf38f5e78"
          },
          {
            "file": "assets/LibraryActions-CThTvzFn.js",
            "fileSha256": "4dd5d605e7db6c0fcaacf0ebe6401a737020db32f9dfb2c20fecbfa1e2df7225",
            "start": 357,
            "sha256": "8ecac1d42e6809eca64703de131b34ce24dae7fbc21fef18a521e68af9ef45b7"
          },
          {
            "file": "assets/LibraryActions-CThTvzFn.js",
            "fileSha256": "4dd5d605e7db6c0fcaacf0ebe6401a737020db32f9dfb2c20fecbfa1e2df7225",
            "start": 6505,
            "sha256": "632386ef6eb1f7c8d093f3c60ac6244601b830d9681bf9637d8411a9aa1b7faf"
          },
          {
            "file": "assets/SharedCourseControls-CTt56XeR.js",
            "fileSha256": "da94a231424a5690efd289a6832e3904cbc59d595e7247126b7f6b02d6cac049",
            "start": 4030,
            "sha256": "eeeb8740108f93a01375b85d251cb3d0d27315140bafd277d59398cba523ee17"
          },
          {
            "file": "assets/SharedCourseInteraction-uUGtzqeZ.js",
            "fileSha256": "67d9a49d7f780d1f57d193af17ef1a60001c453d842cb5a5a5f2a088b0ecaaa0",
            "start": 4547,
            "sha256": "d1b7227d4099718e454ed4177ba5d7f09d61e5496bb4221c59131f102a71b3fc"
          },
          {
            "file": "assets/SharedCourseInteraction-uUGtzqeZ.js",
            "fileSha256": "67d9a49d7f780d1f57d193af17ef1a60001c453d842cb5a5a5f2a088b0ecaaa0",
            "start": 4640,
            "sha256": "9e6eaa7277c393da6bdbe9c7da84092dd2f617d64e717dcd78448e30843e4435"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 1725,
            "sha256": "ded88b6128c545ae258c73c8a7b802b2885e5750c6ee1347ee19e699cc03b5dc"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 1954,
            "sha256": "a5deece0893b5fee8652e8f7c87c056b3ac05b0ddbc02cf067f76151eabb11e2"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 2174,
            "sha256": "4b94ec9278f1b382b964e5cca7da44d3f6a9f41d6e278ecd58b1d2c9c62a1d70"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 2400,
            "sha256": "1f9c74ef90c9f53b168b4cd2ad1e8403222c2544194d3eb49e71c5eafce1a31c"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 2614,
            "sha256": "61a08a43891c4ab42e7d82327fa736d4dd85cecdc0aeff5edc9e8b9d208c73ff"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 5583,
            "sha256": "86aabb935a8179600e44941080b8ab152204e82365834fa33f7dc9c5e52c84af"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 8064,
            "sha256": "76dee091b9078c8596efba1750c429795ce83101fcec4591632c0ba37aa061fc"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 11510,
            "sha256": "64f26d75bb4685958209418d6c1ea89c2e86f9f34f3a37f5ae482f1bccbdae14"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 15055,
            "sha256": "e585eed9f709e8635c7af2b145ab093b9fdd1294ce222f33250f4a070529d367"
          },
          {
            "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
            "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
            "start": 17084,
            "sha256": "6c9dd5918dc171847007b0cb947d65c4ca57cbedf1a12ed593d13b64b4733c0a"
          },
          {
            "file": "assets/course-drag-instructions-C2-yiocq.js",
            "fileSha256": "ecbcb56947eff5a9b3a914f7d17865a73ede7681db13a3fcfb7dd7b2eae32214",
            "start": 2466,
            "sha256": "d46edc572ad9905db0d22e9c446c57c211817b086375697e135f5ccbdfdb3145"
          },
          {
            "file": "assets/index-Bf5vPQKz.js",
            "fileSha256": "016249ce4182bdefc5cfe4dc9762020d87bd01a44197da1e8b8335dd76c6cd64",
            "start": 314,
            "sha256": "0a53f22dc9754adf668840595c0fbc215ef0e8d530f3dd4aede46870bf322cca"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 245540,
            "sha256": "786d795658340afe5ac9d9b52bfbda4cef793847844077fb69f32684154054a6"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 245636,
            "sha256": "8b3773003c0b181f660b86aaf10cc63b65479d3ec55507ba82300b3a40391959"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 245750,
            "sha256": "8b3773003c0b181f660b86aaf10cc63b65479d3ec55507ba82300b3a40391959"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 245864,
            "sha256": "8b3773003c0b181f660b86aaf10cc63b65479d3ec55507ba82300b3a40391959"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 245978,
            "sha256": "4cdbf18b16f63ffc0dfe7f5119c2c293ac0d9b329594b309e02822ba74917032"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246080,
            "sha256": "4cdbf18b16f63ffc0dfe7f5119c2c293ac0d9b329594b309e02822ba74917032"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246182,
            "sha256": "4cdbf18b16f63ffc0dfe7f5119c2c293ac0d9b329594b309e02822ba74917032"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246286,
            "sha256": "c449843b1345e71b8dff96239ccdb0445efce57c4932f0b5e2f45fcfa6ecb197"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246388,
            "sha256": "14903780e0b2c2ca4ab1c160d653462627ec4ab9af5d93ec2c1b44b3fbf48e58"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246497,
            "sha256": "9bf96f6b3a8b3e64606bcd6437c9b57a8d85ad6fd988d68adff1636174fdbd8b"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246602,
            "sha256": "6331acebdbb6180d986a7fd7460aed5448c2d32da479e6a6074c06224e131b73"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246701,
            "sha256": "6331acebdbb6180d986a7fd7460aed5448c2d32da479e6a6074c06224e131b73"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246798,
            "sha256": "6331acebdbb6180d986a7fd7460aed5448c2d32da479e6a6074c06224e131b73"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 246897,
            "sha256": "e86df0b29ac1a955fe6234b67b234aec5d78e19b1760be801b2095994c532f2e"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247004,
            "sha256": "617587d76aef17b9ac936b0017f74b051ecd541cdd1cd5ff28f416d979824383"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247106,
            "sha256": "1bec1d19eddb40e7bb7004607129228bde33fdd500535c3bb1b2c98a3322bbb1"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247216,
            "sha256": "f9bde7992832b8bfa3e0cca0a0479e9de62b9361dc524e377116f65ac70f3444"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247325,
            "sha256": "d65f05ffb690f3c5dff07ec8c21d8641c382f4ec8515e76a16a0db66695d4a59"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247426,
            "sha256": "1ff93cef63e083069a2f339fad11bd916d9426a68d88441859167666376cb097"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247529,
            "sha256": "e4b3125b6e4d1fadebdb4ee70f00af315cbae9aff07a7a812cdb33584b824ab8"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247631,
            "sha256": "31a9f4b8a202ef35ac08cdba4074e3ffa6a881e4b25a15393e901eeb15c6cf2d"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247732,
            "sha256": "7d18b0f68d9c21a27d4a9f387e837c63b25e66ce5d7e6f87f135bf8c6eb2d3ea"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247831,
            "sha256": "90cc1e500229223a0f829c9dcaac8bace95d0167c4a27e1d6a3ae6c9dcdb1451"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 247956,
            "sha256": "c497ee90402a58e6dda96015b44584ed9cf1d1b044563e1c38ea21d7ecd92bcb"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248057,
            "sha256": "c497ee90402a58e6dda96015b44584ed9cf1d1b044563e1c38ea21d7ecd92bcb"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248158,
            "sha256": "c497ee90402a58e6dda96015b44584ed9cf1d1b044563e1c38ea21d7ecd92bcb"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248259,
            "sha256": "c497ee90402a58e6dda96015b44584ed9cf1d1b044563e1c38ea21d7ecd92bcb"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248358,
            "sha256": "77c0f07438d9c87a473e7ae44b556a14ed1b874bfa81bb7f94e516422b57520a"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248459,
            "sha256": "61fee4438365ba2f5cdc5d77e5c0afca75d1c1ea99b22ee358358367de16b126"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248557,
            "sha256": "826f21c3d6777da001fa3bcc61ca2d228267c534b7cfa9cee9dcc096163026cf"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248648,
            "sha256": "39fba8aef9ecdef58df78957ae04b10e2a034b5417ddcd09dea33b2c225b4321"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248762,
            "sha256": "71ff1c75383e242b2c4ad797613e591a6b9033b08532e2dd050d28b72b6578f6"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248873,
            "sha256": "82217d975f81cd7e7c4081d913e31abb5c0802073e9483e999e2b8529f7ef7e0"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 248980,
            "sha256": "93ba830a1892ae3548eee12d60695650eb87507c9cd4f604d290ec48a51a59f4"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 249100,
            "sha256": "93ba830a1892ae3548eee12d60695650eb87507c9cd4f604d290ec48a51a59f4"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 249218,
            "sha256": "3b33b428de6a3a6403adde28609581f1710af540a12a0debaa87f90ccd55937c"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 249337,
            "sha256": "c64bca81cb6fd5c7355ffa4edc88cca641e5da71217a6bec8c39bb78fdd81689"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 249453,
            "sha256": "306ed1fb07d0b80ac9272fb8f8004b25c8ced9859cb4c0908d3300daef651f48"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 249562,
            "sha256": "94992b48df4129af93b50ed93213f979cdfde04b1859fb5640ed296aa627d315"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 249671,
            "sha256": "bd7690f4286c6181b57230c484b43d362b990393af22090f30654996890c94dd"
          },
          {
            "file": "assets/react-Bx5klhp5.js",
            "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
            "start": 249785,
            "sha256": "747d9ad7f8d8f144ea4de6800cb9e75b21110a608e4c10d94fdc643a7244750e"
          }
        ]
      }
    ],
    "preloadTables": [
      {
        "file": "assets/index-L0kQnXVX.js",
        "fileSha256": "f62ce45ffbdd1042abb85a011787ddfea270248b6d6dea0a1e74592257985e2e",
        "binding": "__vite__mapDeps",
        "sha256": "5476ac4f8f38cbc951885e8b2e7dc88c9cdabb64d93ad81a540f715dd2a49913",
        "entries": [
          "assets/HomeDashboard-Dhtuzozh.js",
          "assets/vendor-query-BpstyzIF.js",
          "assets/rolldown-runtime-XKyaHtl9.js",
          "assets/vendor-charts-DlYYzsVH.js",
          "assets/course-access-CDCzy4D9.js",
          "assets/useVideoStats-C8uhXFBV.js",
          "assets/LoginPage-BnO-2IPW.js",
          "assets/i18n-BpitDItR.js",
          "assets/vendor-i18n-BbLWQ5xQ.js",
          "assets/config-HB7U1Ixk.js",
          "assets/useAuthForm-DxL5jDIq.js",
          "assets/AuthPageIntro-Dc9r4edW.js",
          "assets/FormField-CIZFQ6B9.js",
          "assets/label-BfNBVJSB.js",
          "assets/dist-BhlkPpaj.js",
          "assets/cn-DKBHe3o7.js",
          "assets/input-KP71qgbw.js",
          "assets/requirement-badge-DxKu-W52.js",
          "assets/support-text-q4HoHtB5.js",
          "assets/ErrorMessage-BbxdQ4PH.js",
          "assets/notification-banner-DKw0B0-2.js",
          "assets/InlineSpinner-iZLL__OA.js",
          "assets/progress-indicator-ToAcG-cD.js",
          "assets/oauthResume-CtRBhsd-.js",
          "assets/SignupPage-Dt9CEx2Q.js",
          "assets/SignupCompletePage-DbofpKjC.js",
          "assets/EmailChangeConfirmPage-CVNwgx_c.js",
          "assets/vendor-ui-CnQmAjvn.js",
          "assets/ConsentPage-DCDuoU2b.js",
          "assets/TeachingConnectPage-6f6OjJuY.js",
          "assets/select-CMZlTkOr.js",
          "assets/vendor-radix-C_VU0mHS.js",
          "assets/MoodleConnectPage-DG2J5ozF.js",
          "assets/MoodleManagementPage-nGkV75cX.js",
          "assets/link-CW0T2Hwa.js",
          "assets/VideoLibraryPage-DGwtyGBP.js",
          "assets/TagBadge-CJzy6-zF.js",
          "assets/useAuth-CyySO1IG.js",
          "assets/chip-label-ezDv-5Y2.js",
          "assets/useInfiniteScroll-bIcRnTQI.js",
          "assets/textarea--mqZsgCC.js",
          "assets/TagSelector-fe-oomJn.js",
          "assets/TagManagementModal-BL192KhI.js",
          "assets/VideoDetailPage-a-ksyhOd.js",
          "assets/embed-CPeWwTLA.js",
          "assets/ViewerActionsMenu-BiydV-_2.js",
          "assets/VideoCoursesPage-CBnU89hf.js",
          "assets/course-editing-DxVhJiFL.js",
          "assets/vendor-dnd-C54hGhAx.js",
          "assets/VideoCourseDetailPage-B7AgGqo6.js",
          "assets/useVideoPlayback-hbvt6YA3.js",
          "assets/checkbox-DdfUp5vL.js",
          "assets/useVideoPlayback-Bv5fr4tV.css",
          "assets/CourseSharingNotice-D_L_D3ep.js",
          "assets/SharePage-BDijXe-k.js",
          "assets/CourseInvitationPage-BQGAxF5y.js",
          "assets/SettingsPage-BR3YGcfu.js",
          "assets/TryPage-B2XXRud1.js",
          "assets/PricingPage-AJoXA81A.js",
          "assets/LegalPage-DoIWc69w.js",
          "assets/AdminPage-D6RDgJZt.js",
          "assets/GuideIndexPage-DW6XHDoM.js",
          "assets/GuidePage-hggJVG-3.js"
        ]
      },
      {
        "file": "assets/index-8Esr4PcV.js",
        "fileSha256": "5c1845527dcf69457cfb4d5ef16ee4a65bfe5e64a70cd4eb3e0fc6f70922102d",
        "binding": "__vite__mapDeps",
        "sha256": "f0ecdaea7dc93e2a4d6b1f38fb470c470eb9ba057ee05737a241a54a8c3883a7",
        "entries": [
          "assets/HomeDashboard-CJXqMA5g.js",
          "assets/vendor-query-BpstyzIF.js",
          "assets/rolldown-runtime-XKyaHtl9.js",
          "assets/vendor-charts-DlYYzsVH.js",
          "assets/trpc-B0cVtMPG.js",
          "assets/apiConfig-91jwmUBU.js",
          "assets/config-C2GGTZ58.js",
          "assets/vendor-i18n-BbLWQ5xQ.js",
          "assets/notification-banner-7V3X_4B4.js",
          "assets/cn-DKBHe3o7.js",
          "assets/schemas-DDv1cIf9.js",
          "assets/course-access-CDCzy4D9.js",
          "assets/useVideoStats-C00gHyaq.js",
          "assets/LoginPage-DZ09Iw9a.js",
          "assets/i18n-CSU6QuRC.js",
          "assets/vendor-router-uQxeon3i.js",
          "assets/utility-link-D90OsuZW.js",
          "assets/vendor-radix-C_VU0mHS.js",
          "assets/useAuthForm-DxL5jDIq.js",
          "assets/AuthPageIntro-Dc9r4edW.js",
          "assets/FormField-CIZFQ6B9.js",
          "assets/label-BfNBVJSB.js",
          "assets/dist-BhlkPpaj.js",
          "assets/input-KP71qgbw.js",
          "assets/requirement-badge-DxKu-W52.js",
          "assets/support-text-q4HoHtB5.js",
          "assets/ErrorMessage-BHBL3XR0.js",
          "assets/button-BCUQ9h2z.js",
          "assets/InlineSpinner-SiukVnxa.js",
          "assets/progress-indicator-CF-Qjvn7.js",
          "assets/oauthResume-CtRBhsd-.js",
          "assets/SignupPage-D202cDpe.js",
          "assets/landingAnalytics-CPI9ksrs.js",
          "assets/SignupCompletePage-C-b7N0ER.js",
          "assets/LoadingSpinner-D2nlwHHq.js",
          "assets/EmailChangeConfirmPage-DTlO9bzH.js",
          "assets/vendor-ui-AADbc5wM.js",
          "assets/MessageAlert-DWzV5QAl.js",
          "assets/ConsentPage-CdHlQi6G.js",
          "assets/TeachingConnectPage-uw69R1Fg.js",
          "assets/select-C4zSZXKf.js",
          "assets/MoodleConnectPage-BuTkbIDU.js",
          "assets/MoodleManagementPage-iIce6nMI.js",
          "assets/link-CW0T2Hwa.js",
          "assets/VideoLibraryPage-DDNYr-D_.js",
          "assets/TagBadge-TUlng3H6.js",
          "assets/useAuth-Cdqcq1sr.js",
          "assets/chip-label-ZPE7hPVC.js",
          "assets/useInfiniteScroll-C-uzSnnY.js",
          "assets/video-upload-74AROTgA.js",
          "assets/textarea--mqZsgCC.js",
          "assets/TagSelector-D_uTcQm9.js",
          "assets/TagManagementModal-DUE62zqR.js",
          "assets/VideoDetailPage-B98xY4qy.js",
          "assets/embed-DgaL-7B5.js",
          "assets/ViewerActionsMenu-Can99Kvb.js",
          "assets/VideoCoursesPage-DuGomBED.js",
          "assets/course-editing-DxVhJiFL.js",
          "assets/vendor-dnd-C54hGhAx.js",
          "assets/CourseIcons-Dbs5bROh.js",
          "assets/VideoCourseDetailPage-nkdzjxWf.js",
          "assets/useVideoPlayback-pg5eWf_c.js",
          "assets/checkbox-DdfUp5vL.js",
          "assets/useVideoPlayback-Bv5fr4tV.css",
          "assets/CourseSharingNotice-D_L_D3ep.js",
          "assets/SharePage-DxUxO7ZR.js",
          "assets/CourseInvitationPage-Blyg7Qlq.js",
          "assets/SettingsPage-Wow3dcOC.js",
          "assets/TryPage-BAkxwSLm.js",
          "assets/PricingPage-BkJ9f_ul.js",
          "assets/useMeasuredPageReady-sHMm7IQS.js",
          "assets/LegalPage-Cg9dBlGK.js",
          "assets/AdminPage-huERVVww.js",
          "assets/GuideIndexPage-CGZy2oOJ.js",
          "assets/GuidePage-CVjXhfUF.js"
        ]
      },
      {
        "file": "assets/LegacyApp-C9vYlHDs.js",
        "fileSha256": "20de29320716eb7b17ca19640c00c15c3f7551e05a3c7f394b7d939c73ca23d7",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/SharedCourseInteraction-IiciQGTV.js",
        "fileSha256": "37c95aa2e8fd5f333b14704e03f98b6a5d1336288bd4e7680fe3645489208249",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/ViewerActionsMenuController-Ch-cs1gh.js",
        "fileSha256": "8c151b318aab545003b0d05824ef31d01eefec6559e1e68a53e04241ab725f03",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/react-BHba6GXo.js",
        "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
        "binding": "__vite__mapDeps",
        "sha256": "873aa26d3e46f90d9a3331b50e50c3d28281bb014109b7c00784b8bed51148d0",
        "entries": [
          "assets/LegacyApp-LRTIeujM.css"
        ]
      },
      {
        "file": "assets/LegacyApp-DGxxvzwK.js",
        "fileSha256": "bdb08432c350e7ff4d78d40099ba31151c1bd64343ef9f5302fde31d46fe66d1",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/SharedCourseInteraction-D4cWIu27.js",
        "fileSha256": "d29748e3690846a05b3f9d9922cb97aaae2f792d647c16a9b80be9b3a7027d00",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/ViewerActionsMenuController-BvPaTYvV.js",
        "fileSha256": "acb0519fabf623a2d15f60d7fd7107466bbe69d9746d58f0993bba7bd8e10168",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/react-Dl-JqxnC.js",
        "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
        "binding": "__vite__mapDeps",
        "sha256": "2102cf13ea527332c97e56a920a47d0396310ed547ebcc84fd04f582e1eea2a0",
        "entries": [
          "assets/LegacyApp-lXCaoocU.css"
        ]
      },
      {
        "file": "assets/index-C33o2ocB.js",
        "fileSha256": "de46a7927d655396f62ec677b88452ae52df38207518d3f11e9a8fa2f4207fe2",
        "binding": "__vite__mapDeps",
        "sha256": "0ec1acbe5d820b81e1678b8c60d3f8d8941c7b40db5e47a05b8bec704f86d620",
        "entries": [
          "assets/HomeDashboard-CCAejxby.js",
          "assets/vendor-query-BpstyzIF.js",
          "assets/rolldown-runtime-XKyaHtl9.js",
          "assets/vendor-charts-DlYYzsVH.js",
          "assets/trpc-B0cVtMPG.js",
          "assets/apiConfig-91jwmUBU.js",
          "assets/config-C2GGTZ58.js",
          "assets/vendor-i18n-BbLWQ5xQ.js",
          "assets/notification-banner-7V3X_4B4.js",
          "assets/cn-DKBHe3o7.js",
          "assets/schemas-DDv1cIf9.js",
          "assets/course-access-CDCzy4D9.js",
          "assets/useVideoStats-C00gHyaq.js",
          "assets/LoginPage-CC_m-lAd.js",
          "assets/i18n-CSU6QuRC.js",
          "assets/vendor-router-uQxeon3i.js",
          "assets/utility-link-D90OsuZW.js",
          "assets/vendor-radix-C_VU0mHS.js",
          "assets/useAuthForm-DxL5jDIq.js",
          "assets/AuthPageIntro-Dc9r4edW.js",
          "assets/FormField-CIZFQ6B9.js",
          "assets/label-BfNBVJSB.js",
          "assets/dist-BhlkPpaj.js",
          "assets/input-KP71qgbw.js",
          "assets/requirement-badge-DxKu-W52.js",
          "assets/support-text-q4HoHtB5.js",
          "assets/ErrorMessage-BHBL3XR0.js",
          "assets/button-BCUQ9h2z.js",
          "assets/InlineSpinner-SiukVnxa.js",
          "assets/progress-indicator-CF-Qjvn7.js",
          "assets/oauthResume-CtRBhsd-.js",
          "assets/SignupPage-c4FdYdV3.js",
          "assets/landingAnalytics-CPI9ksrs.js",
          "assets/SignupCompletePage-C29KoCTX.js",
          "assets/LoadingSpinner-D2nlwHHq.js",
          "assets/EmailChangeConfirmPage-C22VUv0b.js",
          "assets/vendor-ui-AADbc5wM.js",
          "assets/MessageAlert-DWzV5QAl.js",
          "assets/ConsentPage-CdHlQi6G.js",
          "assets/TeachingConnectPage-BcY4rnZX.js",
          "assets/select-B7fSwzzq.js",
          "assets/MoodleConnectPage-C5yaOMFi.js",
          "assets/MoodleManagementPage-OESLd5iz.js",
          "assets/link-CW0T2Hwa.js",
          "assets/VideoLibraryPage-u3J3i4jQ.js",
          "assets/TagBadge-DsJTbocF.js",
          "assets/useAuth-iddibByD.js",
          "assets/chip-label-ZPE7hPVC.js",
          "assets/useInfiniteScroll-C-uzSnnY.js",
          "assets/video-upload-74AROTgA.js",
          "assets/textarea--mqZsgCC.js",
          "assets/TagSelector-Bp82uyDn.js",
          "assets/TagManagementModal-BOjE1Wpp.js",
          "assets/VideoDetailPage-xgIiWb9L.js",
          "assets/embed-D3loWCmU.js",
          "assets/ViewerActionsMenu-Can99Kvb.js",
          "assets/VideoCoursesPage-BpOy9a4f.js",
          "assets/course-editing-DxVhJiFL.js",
          "assets/vendor-dnd-C54hGhAx.js",
          "assets/CourseIcons-Dbs5bROh.js",
          "assets/VideoCourseDetailPage-B1cHeMkM.js",
          "assets/useVideoPlayback-CvtvZWwV.js",
          "assets/checkbox-DdfUp5vL.js",
          "assets/useVideoPlayback-Bv5fr4tV.css",
          "assets/CourseSharingNotice-D_L_D3ep.js",
          "assets/SharePage-VEZU1_iz.js",
          "assets/CourseInvitationPage-Cg0FTV2m.js",
          "assets/SettingsPage-CrBLycLh.js",
          "assets/TryPage-DwQoiCpR.js",
          "assets/PricingPage-DwuaWZbC.js",
          "assets/useMeasuredPageReady-sHMm7IQS.js",
          "assets/LegalPage-C9ak6-gs.js",
          "assets/AdminPage-BCGU0bJ5.js",
          "assets/GuideIndexPage-C9-xrzCB.js",
          "assets/GuidePage-BJJXW_Lv.js"
        ]
      },
      {
        "file": "assets/index-BfVsDD2d.js",
        "fileSha256": "29426479e7e05ce6bdcb2919c1f21a5be57e46302a397cef07527ee4bdf35b05",
        "binding": "__vite__mapDeps",
        "sha256": "0677c84b67e0b324706f15b223bf01a39666d215e9ab97aa0c0848c9e6c06815",
        "entries": [
          "assets/HomeDashboard-oMhsb5_F.js",
          "assets/vendor-query-D-5gYxiU.js",
          "assets/rolldown-runtime-XKyaHtl9.js",
          "assets/vendor-charts-Z8wjeGpT.js",
          "assets/trpc-DXzIjD5t.js",
          "assets/apiConfig-91jwmUBU.js",
          "assets/config-Bu4MODrR.js",
          "assets/vendor-i18n-CA-aV78A.js",
          "assets/notification-banner-DU3_-jA1.js",
          "assets/cn-CqQd5w3Q.js",
          "assets/schemas-DDv1cIf9.js",
          "assets/course-access-CDCzy4D9.js",
          "assets/useVideoStats-DfLRDV0R.js",
          "assets/LoginPage-Bxx4_VMI.js",
          "assets/i18n-DrEiDpwJ.js",
          "assets/vendor-router-R1t4Km-i.js",
          "assets/utility-link-BOumNHjE.js",
          "assets/vendor-radix-2523uGhT.js",
          "assets/useAuthForm-BHMG8YIb.js",
          "assets/AuthPageIntro-3uDBicrF.js",
          "assets/FormField-DFlB2c-N.js",
          "assets/label-pbmDoDVA.js",
          "assets/dist-BzmS7Nv3.js",
          "assets/input-BVYZvDhs.js",
          "assets/requirement-badge-Bs3gYkYL.js",
          "assets/support-text-S3V-ObBe.js",
          "assets/ErrorMessage-al9FyA04.js",
          "assets/button-USFd0I5d.js",
          "assets/InlineSpinner-CfIBiNTO.js",
          "assets/progress-indicator-t46-Zcq-.js",
          "assets/oauthResume-CtRBhsd-.js",
          "assets/SignupPage-2POvbopq.js",
          "assets/landingAnalytics-BFxDcFVL.js",
          "assets/SignupCompletePage-BdYDf1Bk.js",
          "assets/LoadingSpinner-DgdYvMAK.js",
          "assets/EmailChangeConfirmPage-BzVSFMP3.js",
          "assets/vendor-ui-B0LJ8Cnc.js",
          "assets/MessageAlert-5UtB5etu.js",
          "assets/ConsentPage-khiIImy4.js",
          "assets/TeachingConnectPage-CAs4m3_N.js",
          "assets/select-R257SHk6.js",
          "assets/MoodleConnectPage-X1KECcEv.js",
          "assets/MoodleManagementPage-kyvyl8Qu.js",
          "assets/link-De4Fwj59.js",
          "assets/VideoLibraryPage-DLR5ALm0.js",
          "assets/TagBadge-BctP_SxD.js",
          "assets/useAuth-125aWoCe.js",
          "assets/chip-label-FTwJt0h-.js",
          "assets/useInfiniteScroll-DcEl6LDx.js",
          "assets/video-upload-74AROTgA.js",
          "assets/textarea-BVZGqOGt.js",
          "assets/TagSelector-D9ilOjxw.js",
          "assets/TagManagementModal-BhQKUClW.js",
          "assets/VideoDetailPage-B7qH9o9C.js",
          "assets/embed-2ke4V5jL.js",
          "assets/ViewerActionsMenu-u00N3x56.js",
          "assets/VideoCoursesPage-C4hudL-d.js",
          "assets/course-editing-DxVhJiFL.js",
          "assets/vendor-dnd-DmOcYOgQ.js",
          "assets/CourseIcons-zXj_8yWb.js",
          "assets/VideoCourseDetailPage-DfwyICJW.js",
          "assets/useVideoPlayback-BvKRuTmu.js",
          "assets/checkbox-BJpCDwm0.js",
          "assets/useVideoPlayback-Bv5fr4tV.css",
          "assets/CourseSharingNotice-DKTrZBcp.js",
          "assets/SharePage-BwFVOBIA.js",
          "assets/CourseInvitationPage-BZZWQ7a1.js",
          "assets/SettingsPage-BImL78NO.js",
          "assets/TryPage-CFXuTLIi.js",
          "assets/PricingPage-B5a-g9On.js",
          "assets/useMeasuredPageReady-D8Cvi800.js",
          "assets/LegalPage-FV3T6qDp.js",
          "assets/AdminPage-DLUC0Rls.js",
          "assets/GuideIndexPage-FxgLzfCW.js",
          "assets/GuidePage-DiwCXLr3.js"
        ]
      },
      {
        "file": "assets/LegacyApp-yOIt7eEo.js",
        "fileSha256": "34938d49903855d8c6bf9f3d1ab36370a1aaac0b68fb01c482a6b3f6084702d5",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/SharedCourseInteraction-uUGtzqeZ.js",
        "fileSha256": "67d9a49d7f780d1f57d193af17ef1a60001c453d842cb5a5a5f2a088b0ecaaa0",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/ViewerActionsMenuController-DOhqifyj.js",
        "fileSha256": "01ebdc2172d6f00db6c608e04803e2c274c50c8505959bf54a7b5a5666b03aee",
        "binding": "__vite__mapDeps",
        "sha256": "765863011c298b1bc468d17f966c830c123fb1b105a6359507f6fad34728bd00",
        "entries": [
          "assets/ChatPanel-Bv5fr4tV.css"
        ]
      },
      {
        "file": "assets/react-Bx5klhp5.js",
        "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
        "binding": "__vite__mapDeps",
        "sha256": "2102cf13ea527332c97e56a920a47d0396310ed547ebcc84fd04f582e1eea2a0",
        "entries": [
          "assets/LegacyApp-lXCaoocU.css"
        ]
      }
    ],
    "nonAssetCallbacks": [
      {
        "file": "assets/react-BHba6GXo.js",
        "fileSha256": "3da5778f9d8a071cd93aa6135df7bb74616c8a4d7d12e53af7c4b22dec586caf",
        "binding": "te",
        "kind": "rsc-source-map-url",
        "sha256": "cea910878d9e56a1ca148ec0b9b2153568a92954eb4e858fc10d010c46407242"
      },
      {
        "file": "assets/react-Dl-JqxnC.js",
        "fileSha256": "0de9cdc7181896b2f27d5f3cea402c85789b16c570c66b6256c92a27d2fbe58c",
        "binding": "te",
        "kind": "rsc-source-map-url",
        "sha256": "cea910878d9e56a1ca148ec0b9b2153568a92954eb4e858fc10d010c46407242"
      },
      {
        "file": "assets/react-Bx5klhp5.js",
        "fileSha256": "73b38b60a4a54c0b12fe047db040c5ab4a81f8fd493d2c12477b662371b364eb",
        "binding": "te",
        "kind": "rsc-source-map-url",
        "sha256": "cea910878d9e56a1ca148ec0b9b2153568a92954eb4e858fc10d010c46407242"
      }
    ],
    "symbolicImports": {
      "assets/i18n-BpitDItR.js": [
        {
          "expression": "e.module",
          "mode": "browser-router-no-framework-manifest",
          "moduleUrls": []
        }
      ],
      "assets/router-b_aR5PYV.js": [
        {
          "expression": "e.module",
          "mode": "rsc-payload-route-cache",
          "moduleUrls": []
        }
      ],
      "assets/vendor-router-uQxeon3i.js": [
        {
          "expression": "e.module",
          "mode": "rsc-payload-route-cache",
          "moduleUrls": []
        }
      ],
      "assets/router-Df_ORh0t.js": [
        {
          "expression": "e.module",
          "mode": "rsc-payload-route-cache",
          "moduleUrls": []
        }
      ],
      "assets/router-BzGp0Azc.js": [
        {
          "expression": "e.module",
          "mode": "rsc-payload-route-cache",
          "moduleUrls": []
        }
      ],
      "assets/vendor-router-R1t4Km-i.js": [
        {
          "expression": "e.module",
          "mode": "rsc-payload-route-cache",
          "moduleUrls": []
        }
      ]
    }
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [root, output, archive, source, currentArchive] = process.argv.slice(2);
  if (!root || !output || !archive || !source || !currentArchive) fail('root/output/legacy archive/expected source/current custody required');
  console.log(JSON.stringify(await produce(root, output, archive, source, currentArchive)));
}
