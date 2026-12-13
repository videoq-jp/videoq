import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Stories fail on accessibility violations by default (.storybook/preview.tsx).
// Every `a11y: { test: 'todo' | 'off' }` opt-out must be listed in
// a11y-exceptions.json with a reason and a tracking issue. A new opt-out, a
// higher count, or a stale entry fails the check so the list only shrinks.
const OPT_OUT = /\btest\s*:\s*['"](todo|off)['"]/g;

export function scanStories(root) {
  const counts = {};
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(path); continue; }
      if (!/\.stories\.tsx?$/.test(entry.name)) continue;
      const found = readFileSync(path, 'utf8').match(OPT_OUT)?.length ?? 0;
      if (found) counts[relative(root, path).split(sep).join('/')] = found;
    }
  };
  walk(join(root, 'src'));
  return counts;
}

export function compareExceptions(counts, exceptions) {
  const problems = [];
  const listed = new Map(exceptions.map(entry => [entry.file, entry]));
  for (const entry of exceptions) {
    if (!entry.reason?.trim() || !entry.issue) problems.push(`${entry.file}: record a reason and a tracking issue`);
  }
  for (const [file, count] of Object.entries(counts)) {
    const entry = listed.get(file);
    if (!entry) problems.push(`${file}: ${count} unlisted a11y opt-out(s); fix the violations or add an entry to a11y-exceptions.json`);
    else if (count > entry.count) problems.push(`${file}: ${count} a11y opt-outs exceed the recorded ${entry.count}`);
  }
  for (const entry of exceptions) {
    const count = counts[entry.file] ?? 0;
    if (count < entry.count) problems.push(`${entry.file}: only ${count} opt-out(s) remain; lower the recorded count to ${count}${count ? '' : ' (remove the entry)'}`);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const exceptions = JSON.parse(readFileSync(join(root, 'a11y-exceptions.json'), 'utf8'));
  const counts = scanStories(root);
  const problems = compareExceptions(counts, exceptions);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  console.log(`a11y opt-outs: ${total} in ${Object.keys(counts).length} story file(s)`);
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 1;
  }
}
