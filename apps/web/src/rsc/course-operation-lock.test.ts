import { expect, it, vi } from 'vitest';
import { courseOperationLock } from './course-operation-lock';
it('serializes different actions and ignores repeated or stale releases across owner lifetimes', () => {
  const lock = courseOperationLock(), changed = vi.fn(), unsubscribe = lock.subscribe(changed);
  expect(lock.acquire('edit')).toBeNull(); lock.start(); const first = lock.acquire('edit')!;
  expect(lock.snapshot()).toBe('edit'); expect(lock.acquire('remove')).toBeNull(); first(); first();
  const second = lock.acquire('remove')!; first(); expect(lock.snapshot()).toBe('remove');
  lock.stop(); expect(lock.snapshot()).toBeNull(); lock.start(); const third = lock.acquire('library')!;
  second(); expect(lock.snapshot()).toBe('library'); third(); expect(lock.snapshot()).toBeNull();
  unsubscribe(); const calls = changed.mock.calls.length; lock.acquire('leave'); expect(changed).toHaveBeenCalledTimes(calls);
});
