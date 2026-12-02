import { sharedViewStatus } from './SharedCourseBoundary';
import { currentAccessAttempt, sharedAccessDecision, type AccessAttempt, type AccessResponse } from './shared-access-decision';

const scope = { slug: 'sample', courseId: 42, locale: 'ja' as const, subject: 'A', snapshot: 'fresh' };
const lifetime = { active: true };
const attempt: AccessAttempt = { lifetime, snapshot: 'fresh', token: 'new', expired: false };
const response: AccessResponse = { ok: true, view: 'base', request: 'new', slug: 'sample', courseId: 42, subject: 'A', expiresAt: '2099-01-01' };
const decide = (a = attempt, r = response, admitted = true, expired = false, blocked = false) =>
  sharedAccessDecision(scope, 'base', lifetime, a, admitted, r, expired, blocked);

it('admits the current lifetime and rejects old ABA lifetimes even with identical metadata', () => {
  expect(decide().accepted).toBe(true);
  expect(decide({ ...attempt, lifetime: { active: true } }).belongs).toBe(false);
  expect(currentAccessAttempt({ active: false }, attempt, true)).toBe(false);
});
it.each([
  { ...attempt, expired: true }, { ...attempt, token: 'old' }, { ...attempt, snapshot: 'old' },
])('rejects a stale attempt %j', stale => { expect(decide(stale).belongs).toBe(false); });
it.each([
  { ...response, view: 'old' }, { ...response, request: 'old' },
  { ...response, slug: 'other' }, { ...response, courseId: 43 }, { ...response, subject: 'B' },
])('rejects stale response metadata %j', stale => { expect(decide(attempt, stale).accepted).toBe(false); });
it('keeps pause, expiry and sticky identity denial closed', () => {
  expect(decide(attempt, response, false).accepted).toBe(false);
  expect(decide(attempt, response, true, true).accepted).toBe(false);
  expect(decide(attempt, response, true, false, true).accepted).toBe(false);
});
it.each([401, 403, 404, 410, 503])('preserves a current denial %s without accepting controls', status => {
  const result = decide(attempt, { ok: false, view: 'base', request: 'new', status });
  expect(result.belongs).toBe(true); expect(result.accepted).toBe(false);
  expect(decide({ ...attempt, lifetime: { active: false } }, { ok: false, view: 'base', request: 'new', status }).belongs).toBe(false);
});
it('requires a committed new snapshot after suspend, including failed refreshes', () => {
  for (const status of ['checking', 'failed'] as const) {
    const state = { snapshot: 'old', status };
    // Resolving a promise does not update the committed snapshot.
    expect(sharedViewStatus(state, 'old')).toBe(status);
    expect(sharedViewStatus(state, 'fresh')).toBe('ready');
  }
});
