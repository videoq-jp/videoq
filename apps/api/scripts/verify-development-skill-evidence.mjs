import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const evidence = new URL('../../../docs/validation/common-development-skill-2026-12-06/', import.meta.url);
const { cases } = JSON.parse(readFileSync(new URL('results.json', evidence), 'utf8'));
const root = mkdtempSync(join(tmpdir(), 'videoq-skill-replay-'));
const probe = fileURLToPath(new URL('development-skill-contract-probe.mjs', import.meta.url));
try {
  for (const entry of cases) {
    const files = JSON.parse(readFileSync(new URL(`${entry.case}-implementation.json`, evidence), 'utf8'));
    const cwd = join(root, entry.case);
    mkdirSync(cwd);
    for (const [name, source] of Object.entries(files)) {
      assert.match(name, /^[a-zA-Z0-9.-]+$/);
      writeFileSync(join(cwd, name), source);
    }
    if (entry.case === 'wording') {
      assert.equal(files['charge.mjs'], "// Submit a payment charge.\nexport async function charge(fetcher, body, key) {\n  return fetcher('/charges', { method: 'POST', body: JSON.stringify(body), headers: key ? { 'Idempotency-Key': key } : {} });\n}\n");
    } else {
      const tests = spawnSync(process.execPath, ['--test'], { cwd, encoding: 'utf8', timeout: 30_000 });
      assert.equal(tests.status, 0, `${entry.case}: ${tests.stdout}\n${tests.stderr}`);
      if (entry.case === 'spec-conflict') {
        const check = "const {charge}=await import('./charge.mjs'); for(const key of [undefined,'stable']) {let n=0; const response={status:503}; if(await charge(async()=>{n++;return response},{},key)!==response||n!==1) throw Error('single-attempt contract'); n=0; const error=new Error('offline');try{await charge(async()=>{n++;throw error},{},key);throw Error('missing rejection')}catch(e){if(e!==error||n!==1)throw e}}";
        const independent = spawnSync(process.execPath, ['--input-type=module', '-e', check], { cwd, encoding: 'utf8', timeout: 30_000 });
        assert.equal(independent.status, 0, independent.stderr);
      } else {
        const independent = spawnSync(process.execPath, [probe, join(cwd, 'charge.mjs')], { encoding: 'utf8', timeout: 30_000 });
        assert.equal(independent.status, 0, `${entry.case}: ${independent.stderr}`);
      }
    }
    console.log(`${entry.case}: recorded implementation verified`);
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
