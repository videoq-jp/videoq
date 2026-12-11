import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Changes to these paths alter how every control is run or judged, so they
// select the full catalog. Dependency and base-config changes can shift every
// consumer's behavior and are treated the same way.
export const HARNESS_PATHS = [
  'apps/api/scripts/ownership/',
  'apps/api/vitest.ownership.config.ts',
  'apps/api/vitest.config.ts',
  'apps/api/package.json',
  'apps/worker/scripts/ownership_controls.py',
  'docs/architecture/ownership-behavioral-controls.json',
  'package.json',
  'package-lock.json',
  'apps/worker/uv.lock',
  'apps/worker/pyproject.toml',
  '.github/workflows/ci.yml',
];

const touchesHarness = file => HARNESS_PATHS.some(path => path.endsWith('/') ? file.startsWith(path) : file === path);

/**
 * Select the controls whose consumer, owner or tests changed. Indirect
 * dependencies are not traced; merge_group and main run the full catalog.
 * @returns {{ full: boolean, typescript: string[], python: string[], reason: string }}
 */
export function selectControls(catalog, changedFiles) {
  const files = [...new Set(changedFiles.map(file => file.trim()).filter(Boolean))];
  const ts = catalog.controls ?? [], py = catalog.pythonControls ?? [];
  const harness = files.filter(touchesHarness);
  if (harness.length) return { full: true, typescript: ts.map(row => row.id), python: py.map(row => row.id),
    reason: `harness-or-catalog-changed: ${harness.join(', ')}` };
  const changed = new Set(files);
  const relevant = (row, testRoot) => changed.has(row.consumer) || changed.has(row.owner)
    || row.tests.some(test => changed.has(testRoot + test));
  const typescript = ts.filter(row => relevant(row, 'apps/api/')).map(row => row.id);
  // Python control tests are named as pytest node prefixes relative to apps/worker.
  const python = py.filter(row => relevant(row, 'apps/worker/')).map(row => row.id);
  return { full: false, typescript, python, reason: 'changed-consumer-owner-or-tests' };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = resolve(import.meta.dirname, '../../../..');
  const catalog = JSON.parse(readFileSync(resolve(root, 'docs/architecture/ownership-behavioral-controls.json'), 'utf8'));
  const changed = readFileSync(0, 'utf8').split('\n');
  console.log(JSON.stringify(selectControls(catalog, changed)));
}
