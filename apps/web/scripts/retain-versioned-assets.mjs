// Build-only, explicit trusted inputs. Never downloads or modifies an artifact.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { parse } from 'acorn';

// Resolve through the existing declared Tailwind build dependency, not an
// incidental hoisted package or a downloaded parser.
const postcss = createRequire(import.meta.resolve('@tailwindcss/postcss'))('postcss');
const { analyze } = createRequire(import.meta.resolve('eslint'))('eslint-scope');

const MAX_ARTIFACT = 64 * 1024 * 1024;
const MAX_TOTAL = 192 * 1024 * 1024;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fail = (reason) => { throw new Error(`Asset retention: ${reason}`); };
const hashAsset = (name) => /^assets\/[A-Za-z0-9_][A-Za-z0-9_.-]*-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|ttf|otf|png|jpe?g|gif|svg|webp|avif|ico)$/.test(name);
function safePath(name) {
  if (typeof name !== 'string' || !name || name.includes('\\') || name.includes('%') ||
      name.includes(':') || [...name].some((character) => character.charCodeAt(0) < 32) ||
      isAbsolute(name) || name.split('/').some((p) => !p || p === '.' || p === '..')) fail('unsafe entry path');
  return name;
}
async function readRegular(file) {
  if (typeof constants.O_NOFOLLOW !== 'number') fail('no-follow file reads unsupported');
  // Check and read the same open inode. NOFOLLOW refuses a symlink swap and
  // NONBLOCK lets us reject FIFOs/devices without hanging while opening them.
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!(await handle.stat()).isFile()) fail('non-regular manifest/archive/entry');
    return await handle.readFile();
  } finally { await handle.close(); }
}
async function regular(root, name) {
  safePath(name);
  let current = root;
  for (const part of name.split('/')) {
    current = join(current, part);
    const info = await lstat(current);
    if (info.isSymbolicLink()) fail('symlink entry');
    if (current === join(root, name) ? !info.isFile() : !info.isDirectory()) fail('non-regular entry');
  }
  return readRegular(current);
}
async function pinned(file, expected) {
  if (!/^[a-f0-9]{64}$/.test(expected ?? '')) fail('expected SHA256 required');
  const bytes = await readRegular(file);
  if (digest(bytes) !== expected) fail('input digest mismatch');
  return bytes;
}
function walk(node, visit, ancestors = []) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string') visit(node, ancestors);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit, [...ancestors, node]));
    else if (value && typeof value === 'object') walk(value, visit, [...ancestors, node]);
  }
}
function staticString(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return null;
}
// These are attestations of reviewed, fixed build output, not a JS interpreter.
// Every slice and call is bound to the separately pinned input config and file.
function reviewedURLs(own, input) {
  const modules = new Map(), allowed = new Map();
  for (const [file, entry] of own) if (file.endsWith('.js')) {
    const text = entry.bytesData.toString('utf8');
    const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
    const parents = new Map(); walk(ast, (node, ancestors) => parents.set(node, ancestors.at(-1)));
    const scope = analyze(ast, { ecmaVersion: 2024, sourceType: 'module' }).scopes.find((item) => item.type === 'module');
    modules.set(file, { file, text, ast, parents, scope, entry }); allowed.set(file, new Map());
  }
  const slice = (mod, node) => mod.text.slice(node.start, node.end);
  const pinnedSlice = (mod, node, expected) => {
    if (!node || !/^[a-f0-9]{64}$/.test(expected ?? '') || digest(slice(mod, node)) !== expected) fail('reviewed AST slice mismatch');
  };
  const moduleFor = (contract) => {
    const mod = modules.get(contract.file);
    if (!mod || mod.entry.sha256 !== contract.fileSha256) fail('reviewed file hash mismatch');
    return mod;
  };
  const declaration = (mod, name) => mod.scope.set.get(name)?.defs.find((def) => def.type === 'Variable')?.node;
  const initialWrite = (ref, decl) => ref.init && ref.isWriteOnly() && ref.identifier === decl.id;
  const tables = new Map();
  for (const contract of input.preloadTables ?? []) {
    const mod = moduleFor(contract), decl = declaration(mod, contract.binding);
    pinnedSlice(mod, decl, contract.sha256);
    if (tables.has(contract.file) || decl.init?.type !== 'ArrowFunctionExpression' || decl.init.params.length !== 3) fail('invalid dependency table');
    const arrays = []; walk(decl.init, (node) => { if (node.type === 'ArrayExpression') arrays.push(node); });
    if (arrays.length !== 1 || arrays[0].elements.some((node) => staticString(node) === null) ||
        JSON.stringify(arrays[0].elements.map(staticString)) !== JSON.stringify(contract.entries)) fail('non-finite dependency table');
    const [index, cache, data] = decl.init.params;
    if (index.type !== 'Identifier' || cache.type !== 'AssignmentPattern' || cache.left.type !== 'Identifier' ||
        data.type !== 'AssignmentPattern' || data.left.type !== 'Identifier') fail('invalid dependency table parameters');
    const [i, m, d] = [index.name, cache.left.name, data.left.name];
    const expectedTable = parse(`const ${contract.binding}=(${i},${m}=${contract.binding},${d}=(${m}.f||(${m}.f=${JSON.stringify(contract.entries)})))=>${i}.map(${i}=>${d}[${i}]);`, { ecmaVersion: 'latest', sourceType: 'module' }).body[0].declarations[0].init;
    const shape = (node) => JSON.stringify(node, (key, value) => ['start', 'end', 'range', 'raw'].includes(key) ? undefined : value);
    if (shape(decl.init) !== shape(expectedTable)) fail('changed dependency table dataflow');
    for (const value of contract.entries) if (!own.has(value) || !hashAsset(value)) fail('unretained dependency table entry');
    // The pinned generator's only self-reference is its default cache parameter.
    for (const ref of mod.scope.set.get(contract.binding).references) {
      if (initialWrite(ref, decl)) continue;
      const node = ref.identifier, parent = mod.parents.get(node);
      if (node.start > decl.start && node.end < decl.end) {
        if (parent?.type !== 'AssignmentPattern' || parent.right !== node || parent !== decl.init.params[1]) fail('table self-reference escape');
      } else if (ref.isWrite() || parent?.type !== 'CallExpression' || parent.callee !== node || parent.arguments.length !== 1) fail('dependency table mutation/escape');
    }
    tables.set(contract.file, { ...contract, mod, decl });
  }
  const claimed = new Set();
  for (const contract of input.preloadHelpers ?? []) {
    const mod = moduleFor(contract), decl = declaration(mod, contract.binding);
    pinnedSlice(mod, decl, contract.sha256);
    if (claimed.has(contract.file) || decl.init?.type !== 'FunctionExpression' || decl.init.params.length !== 3) fail('invalid preload helper');
    claimed.add(contract.file);
    const prefix = declaration(mod, contract.prefix.binding); pinnedSlice(mod, prefix, contract.prefix.sha256);
    const fn = prefix.init;
    if (fn?.type !== 'FunctionExpression' || fn.params.length !== 1 || fn.params[0].type !== 'Identifier' ||
        fn.body.body.length !== 1 || fn.body.body[0].type !== 'ReturnStatement') fail('invalid preload prefix');
    const value = fn.body.body[0].argument;
    if (value?.type !== 'BinaryExpression' || value.operator !== '+' || staticString(value.left) !== '/' ||
        value.right.type !== 'Identifier' || value.right.name !== fn.params[0].name) fail('external preload origin');
    let prefixReads = 0;
    for (const ref of mod.scope.set.get(contract.prefix.binding).references) {
      if (initialWrite(ref, prefix)) continue;
      const parent = mod.parents.get(ref.identifier);
      if (ref.isWrite() || ref.identifier.start < decl.start || ref.identifier.end > decl.end || parent?.type !== 'CallExpression' || parent.callee !== ref.identifier) fail('preload prefix mutation/escape');
      prefixReads++;
    }
    if (prefixReads !== 1) fail('unbound preload prefix');
    const exports = mod.ast.body.filter((node) => node.type === 'ExportNamedDeclaration').flatMap((node) => node.specifiers)
      .filter((node) => node.local.name === contract.binding).map((node) => node.exported.name).sort();
    if (JSON.stringify(exports) !== JSON.stringify([...contract.exports].sort())) fail('preload export mismatch');
    const seenCalls = [], dependencies = new Set();
    for (const caller of modules.values()) {
      const bindings = caller === mod ? [contract.binding] : [];
      for (const node of caller.ast.body) {
        if (!node.source || !['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type)) continue;
        const target = posix.normalize(posix.join(posix.dirname(caller.file), node.source.value));
        if (target !== contract.file) continue;
        if (node.type !== 'ImportDeclaration' || node.specifiers.some((spec) => spec.type !== 'ImportSpecifier')) fail('namespace/re-export preload escape');
        for (const spec of node.specifiers) if (exports.includes(spec.imported.name)) bindings.push(spec.local.name);
      }
      for (const binding of bindings) for (const ref of caller.scope.set.get(binding)?.references ?? []) {
        if (caller === mod && initialWrite(ref, decl)) continue;
        const node = ref.identifier, parent = caller.parents.get(node);
        if (parent?.type === 'ExportSpecifier' && parent.local === node && caller === mod && exports.includes(parent.exported.name)) continue;
        if (ref.isWrite() || parent?.type !== 'CallExpression' || parent.callee !== node || parent.arguments.length !== 2 ||
            parent.arguments[0].type !== 'ArrowFunctionExpression' || parent.arguments[0].params.length) fail('preload alias/mutation escape or unknown call flow');
        const expected = contract.calls.find((call) => call.file === caller.file && call.start === parent.start);
        if (!expected || expected.fileSha256 !== caller.entry.sha256) fail('unreviewed preload call');
        pinnedSlice(caller, parent, expected.sha256); seenCalls.push(expected);
        const arg = parent.arguments[1];
        if (arg.type === 'ArrayExpression' && arg.elements.length === 0) continue;
        const table = tables.get(caller.file);
        if (!table || arg.type !== 'CallExpression' || arg.callee.type !== 'Identifier' || arg.callee.name !== table.binding ||
            !caller.scope.set.get(table.binding).references.some((r) => r.identifier === arg.callee) || arg.arguments.length !== 1 || arg.arguments[0].type !== 'ArrayExpression') fail('unknown preload dependency flow');
        for (const index of arg.arguments[0].elements) {
          if (index?.type !== 'Literal' || !Number.isInteger(index.value) || index.value < 0 || index.value >= table.entries.length) fail('dependency index/hole/spread');
          dependencies.add(table.entries[index.value]);
        }
      }
    }
    if (seenCalls.length !== contract.calls.length || new Set(seenCalls).size !== seenCalls.length) fail('missing/duplicate reviewed preload call');
    let urls = 0;
    walk(decl.init, (node) => {
      if (node.type === 'NewExpression' && node.callee.name === 'URL' && node.arguments.length === 2 && slice(mod, node.arguments[1]) === 'import.meta.url') {
        if (staticString(node.arguments[0]) !== null) fail('changed preload resolver');
        allowed.get(mod.file).set(node.start, [...dependencies].map((file) => '/' + file)); urls++;
      }
    });
    if (urls !== 1) fail('changed preload URL count');
  }
  for (const contract of input.nonAssetCallbacks ?? []) {
    const mod = moduleFor(contract), variable = mod.scope.set.get(contract.binding);
    const fn = variable?.defs.find((def) => def.type === 'FunctionName')?.node;
    pinnedSlice(mod, fn, contract.sha256);
    if (fn.type !== 'FunctionDeclaration' || contract.kind !== 'rsc-source-map-url') fail('invalid non-asset callback');
    for (const ref of variable.references) {
      const parent = mod.parents.get(ref.identifier);
      if (ref.isWrite() || parent?.type !== 'Property' || parent.value !== ref.identifier || parent.key.name !== 'findSourceMapURL') fail('non-asset callback escape');
    }
    let urls = 0;
    walk(fn, (node) => {
      if (node.type === 'NewExpression' && node.callee.name === 'URL') {
        if (node.arguments.length !== 2 || staticString(node.arguments[0]) !== '/__vite_rsc_findSourceMapURL' || slice(mod, node.arguments[1]) !== 'import.meta.url') fail('changed non-asset URL');
        allowed.get(mod.file).set(node.start, []); urls++;
      }
      if (node.type === 'ImportExpression' || node.type === 'CallExpression' && ['fetch', 'callServer'].includes(node.callee.name)) fail('non-asset callback side effect');
    });
    if (urls !== 1) fail('changed non-asset URL count');
  }
  return allowed;
}
function references(name, bytes, declarations = [], approvedURLs = new Map()) {
  const text = bytes.toString('utf8');
  const literals = [], symbolic = [];
  if (name.endsWith('.js')) {
    const ast = parse(text, { ecmaVersion: 'latest', sourceType: 'module' });
    walk(ast, (node) => {
      if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) && node.source) literals.push(node.source.value);
      if (node.type === 'ImportExpression') {
        if (staticString(node.source) !== null) literals.push(staticString(node.source));
        else symbolic.push({ node: node.source, expression: text.slice(node.source.start, node.source.end) });
      }
      if (node.type === 'NewExpression' && node.callee.name === 'URL' && node.arguments.length === 2 &&
          text.slice(node.arguments[1].start, node.arguments[1].end) === 'import.meta.url') {
        if (approvedURLs.has(node.start)) literals.push(...approvedURLs.get(node.start));
        else if (staticString(node.arguments[0]) !== null) literals.push(staticString(node.arguments[0]));
        else fail('symbolic asset URL');
      }
    });
  } else if (name.endsWith('.css')) {
    const css = postcss.parse(text);
    const decode = (value) => value.replace(/\\(?:([a-fA-F0-9]{1,6})\s?|([^\r\n]))/g,
      (_, hex, escaped) => hex ? String.fromCodePoint(Number.parseInt(hex, 16) || 0xfffd) : escaped);
    const urls = (value) => {
      for (const match of decode(value).matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)'";]+))\s*\)/gi)) literals.push(match[1] ?? match[2] ?? match[3]);
    };
    css.walkDecls((decl) => urls(decl.value));
    css.walkAtRules((rule) => {
      if (decode(rule.name).toLowerCase() !== 'import') return;
      const value = decode(rule.params); const quoted = value.match(/^\s*["']([^"']+)["']/);
      if (quoted) literals.push(quoted[1]); else urls(rule.params);
    });
  }
  if (symbolic.length !== declarations.length) fail('unreviewed symbolic import');
  symbolic.forEach(({ node, expression }, index) => {
    const approved = declarations[index];
    if (approved.expression !== expression || !['browser-router-no-framework-manifest', 'rsc-payload-route-cache'].includes(approved.mode) ||
        node.type !== 'MemberExpression' || node.computed || node.object.type !== 'Identifier' || node.property.name !== 'module' ||
        !Array.isArray(approved.moduleUrls)) fail('invalid route.module contract');
    literals.push(...approved.moduleUrls);
  });
  return literals;
}
function localReference(file, spec) {
  if (typeof spec !== 'string') fail('non-string reference');
  if (/^(?:data:|https:\/\/|#)/.test(spec)) return null;
  if (!spec.startsWith('.') && !spec.startsWith('/')) fail('unresolved bare reference');
  const url = new URL(spec, `https://retention.invalid/${file}`);
  if (url.origin !== 'https://retention.invalid' || url.search || /%|\\/.test(url.pathname)) fail('unsafe asset reference');
  return safePath(url.pathname.slice(1));
}
export async function retainAssets(config) {
  if (config.schema !== 1 || !Array.isArray(config.artifacts) || !config.artifacts.length || config.artifacts.length > 3) fail('invalid artifact configuration');
  const output = resolve(config.output);
  // Output parent must already exist; canonical paths prevent aliasing inputs.
  const canonicalOutput = join(await realpath(dirname(output)), output.split(/[\\/]/).at(-1));
  const union = new Map(), artifacts = [], refs = [];
  for (const input of config.artifacts) {
    const root = await realpath(input.root);
    if ((await lstat(input.root)).isSymbolicLink()) fail('symlink artifact root');
    if (!relative(root, canonicalOutput).startsWith('..') || !relative(canonicalOutput, root).startsWith('..')) fail('overlapping output/input');
    const raw = await pinned(input.manifest, input.manifestSha256);
    const manifest = JSON.parse(raw);
    if (manifest.source !== input.source || !/^[a-f0-9]{40}$/.test(input.source) || !Array.isArray(manifest.files)) fail('invalid provenance');
    if (input.archive) {
      if (manifest.archiveSha256 !== input.archiveSha256) fail('archive provenance mismatch');
      await pinned(input.archive, input.archiveSha256);
    } else if (input.provenance !== 'local-production-bundle') fail('archive provenance required');
    const prefix = safePath(input.publicPrefix) + '/';
    const files = new Map();
    let size = 0;
    for (const entry of manifest.files) {
      safePath(entry.path);
      if (files.has(entry.path) || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !/^[a-f0-9]{64}$/.test(entry.sha256)) fail('invalid/duplicate entry');
      size += entry.bytes;
      if (size > MAX_ARTIFACT) fail('artifact exceeds 64MiB');
      const bytes = await regular(root, entry.path);
      if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) fail('entry hash/bytes mismatch');
      files.set(entry.path, { ...entry, bytesData: bytes });
    }
    // No undeclared files, symlinks or special files may hide inside an input.
    async function checkDirectory(directory, parent = '') {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const name = parent + entry.name;
        if (entry.isDirectory()) await checkDirectory(join(directory, entry.name), name + '/');
        else if (!entry.isFile() || !files.has(name)) fail('undeclared/non-regular artifact entry');
      }
    }
    await checkDirectory(root);
    if (!Array.isArray(input.assets) || input.assets.some((name) => !hashAsset(name) || !files.has(prefix + name)) ||
        new Set(input.assets).size !== input.assets.length) fail('private/invalid retention selection');
    const selected = [...files.keys()].filter((name) => name.startsWith(prefix) && hashAsset(name.slice(prefix.length)));
    if (selected.length !== input.assets.length || selected.some((name) => !input.assets.includes(name.slice(prefix.length)))) fail('incomplete retention selection');
    if (!selected.length) fail('missing public hash assets');
    const declarations = input.symbolicImports ?? {};
    for (const file of Object.keys(declarations)) if (!selected.includes(prefix + file)) fail('unbound symbolic contract');
    const own = new Map();
    for (const name of selected) {
      const file = name.slice(prefix.length), entry = files.get(name);
      const prior = union.get(file);
      if (prior && prior.sha256 !== entry.sha256) fail('same-name different-content');
      const item = { path: file, bytes: entry.bytes, sha256: entry.sha256, bytesData: entry.bytesData };
      union.set(file, item); own.set(file, item);
    }
    const approvedURLs = reviewedURLs(own, input);
    for (const [file, entry] of own) for (const spec of references(file, entry.bytesData, declarations[file], approvedURLs.get(file))) {
      const target = localReference(file, spec);
      if (target && !own.has(target)) fail(`missing retained reference in ${file}`);
      if (target) refs.push({ source: input.source, file, target });
    }
    artifacts.push({ source: input.source, manifestSha256: input.manifestSha256, bytes: size, own });
  }
  const projected = artifacts.map((artifact) => ({ source: artifact.source, manifestSha256: artifact.manifestSha256,
    bytes: artifact.bytes + [...union.values()].filter((entry) => !artifact.own.has(entry.path)).reduce((sum, entry) => sum + entry.bytes, 0) }));
  if (projected.some((artifact) => artifact.bytes > MAX_ARTIFACT)) fail('retained artifact exceeds 64MiB');
  if (projected.reduce((sum, artifact) => sum + artifact.bytes, 0) > MAX_TOTAL) fail('artifacts exceed 192MiB');
  const entries = [...union.values()].sort((a, b) => a.path.localeCompare(b.path, 'en'));
  const contracts = config.artifacts.map((input) => {
    const contract = { ...input }; delete contract.root; delete contract.manifest; delete contract.archive;
    return contract;
  });
  const report = { schema: 1, kind: 'public-hash-assets-only', contractSha256: digest(JSON.stringify(contracts)), artifacts: projected,
    files: entries.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 })), references: refs,
    releaseAcceptance: 'requires final bridge/RSC/recovery bundle verification and independent skew acceptance' };
  // Validation finishes before output creation. Existing output is never reused.
  await mkdir(output, { mode: 0o700 });
  for (const entry of entries) {
    const target = join(output, entry.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, entry.bytesData, { flag: 'wx', mode: 0o600 });
  }
  const bytes = Buffer.from(JSON.stringify(report, null, 2) + '\n');
  await writeFile(join(output, 'retention-manifest.json'), bytes, { flag: 'wx', mode: 0o600 });
  return { ...report, output, manifestSha256: digest(bytes) };
}
export async function retainFromConfig(file, expected) {
  return retainAssets(JSON.parse(await pinned(file, expected)));
}
export async function installRetainedAssets(dist, retained) {
  if ((await lstat(dist)).isSymbolicLink()) fail('symlink build output');
  const targetRoot = await realpath(dist);
  const current = async (entry) => {
    try {
      const bytes = await regular(targetRoot, entry.path);
      if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) fail('current/retained asset collision');
      return true;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    return false;
  };
  // Check every collision before adding assets; never replace current output.
  for (const entry of retained.files) { safePath(entry.path); if (!hashAsset(entry.path)) fail('private install entry'); await current(entry); }
  for (const entry of retained.files) {
    let directory = targetRoot;
    for (const part of entry.path.split('/').slice(0, -1)) {
      directory = join(directory, part);
      try { await mkdir(directory); } catch (error) { if (error.code !== 'EEXIST') throw error; }
      const info = await lstat(directory);
      if (!info.isDirectory() || info.isSymbolicLink()) fail('symlink/non-directory build output');
    }
    const bytes = await regular(retained.output, entry.path);
    if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) fail('retained output changed');
    try { await writeFile(join(targetRoot, entry.path), bytes, { flag: 'wx' }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; await current(entry); }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await retainFromConfig(process.argv[2], process.argv[3]);
  console.log(JSON.stringify({ files: result.files.length, manifestSha256: result.manifestSha256, artifacts: result.artifacts }));
}
