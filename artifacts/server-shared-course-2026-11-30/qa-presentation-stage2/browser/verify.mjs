import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const json = async name => JSON.parse(await readFile(new URL(`${name}.json`, import.meta.url), 'utf8'));
const logs = async name => (await readFile(new URL(name, import.meta.url), 'utf8')).trim().split('\n').map(line => JSON.parse(line));
const stages = await Promise.all(['mobile-unsent', 'desktop-unsent', 'mobile-returned'].map(json));
assert.deepEqual(stages.map(s => s.width), [390, 1280, 390]);
for (const stage of stages) {
  assert.equal(stage.probe.id, stages[0].probe.id); assert.equal(stage.timeOrigin, stages[0].timeOrigin);
  assert.equal(stage.resources.length, stages[0].resources.length);
  assert.equal(stage.forms, 1);
  assert.equal(stage.fields.filter(f => f.value === '幅変更で保持する質問').length, 1);
  assert.equal(stage.fields.filter(f => f.value === '幅変更で保持する内容').length, 1);
  assert.equal(stage.tabs.find(t => t.text === 'Q&A').selected, 'true');
}
assert(stages[2].probe.events.every(e => e.type === 'resize'));
const cancelled = await json('cancelled'); assert(!cancelled.fields.some(f => f.tag === 'TEXTAREA'));
const sending = await json('sending-desktop'); assert(sending.fields.filter(f => f.value).every(f => f.disabled));
const completed = await json('write-completed'); assert(completed.headings.includes('幅変更中の遅い投稿'));
assert.equal(completed.fields.filter(f => f.tag === 'TEXTAREA' && f.value === '').length, 1);
const ownerReturn = await json('owner-a-empty-form'); assert(ownerReturn.fields.every(f => f.value === ''));
const revoked = await json('revoked'); assert.equal(revoked.fields.length, 0); assert.equal(revoked.forms, 0); assert.equal(revoked.tabs.length, 0);
const requests = await logs('requests.jsonl');
assert.equal(requests.filter(e => e.kind === 'qa-request' && e.procedure === 'qa.ask').length, 1);
assert.equal(requests.filter(e => e.kind === 'qa-committed').length, 1);
assert.equal(requests.filter(e => e.kind === 'qa-response' && e.id === 'resize-write' && e.phase === 'released').length, 1);
const readRequests = await logs('read-requests.jsonl');
assert.equal(readRequests.filter(e => e.kind === 'qa-request').length, 1);
assert.equal(readRequests.filter(e => e.kind === 'qa-read-ready').length, 1);
assert.equal(readRequests.filter(e => e.kind === 'qa-committed').length, 0);
assert.equal(readRequests.filter(e => e.kind === 'qa-response' && e.phase === 'released').length, 1);
console.log(JSON.stringify({ passed: true, source: '9e7a231b600d23b7cad3b24119e86d9bfa620c95', widths: stages.map(s => s.width), writeRequests: 1, writeCommits: 1, delayedReadRequests: 1,
  limitations: ['DOM count/state/request evidence, no direct React controller mount instrumentation', 'delayed read is same-owner empty list, not cross-owner late-data replay', 'desktop-unsent.jpg is stale 390px capture; desktop assertion uses AX/JSON', 'quality independent acceptance pending'] }, null, 2));
