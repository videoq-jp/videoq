import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { SharedCourseBoundary, useSharedCourseAdmission } from './SharedCourseBoundary';
import { SESSION_CHANGING_EVENT, SESSION_CHECK_EVENT } from '../lib/session-events';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn<() => Promise<void>>() }));
vi.mock('react-router', () => ({ useRevalidator: () => ({ revalidate: refresh }) }));
const props = { slug: 'sample', courseId: 42, locale: 'en' as 'ja' | 'en', snapshot: 'initial',
  checking: <p role="status">Checking shared link</p>, failure: <p role="alert">Shared check failed</p>, retry: <button>Retry shared link</button> };
function Control({ slug = 'sample', id = 42, locale = 'en' }: { slug?: string; id?: number; locale?: 'ja' | 'en' }) {
  return <input aria-label="Question draft" disabled={!useSharedCourseAdmission(slug, id, locale)} />;
}
const view = (overrides: Partial<typeof props> = {}, control = <Control />) => <StrictMode><SharedCourseBoundary {...props} {...overrides}>{control}</SharedCourseBoundary></StrictMode>;
function deferred() {
  let resolve!: () => void, reject!: (error: Error) => void;
  const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
beforeEach(() => {
  refresh.mockReset().mockResolvedValue();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('fails closed without a shared boundary and admits only the matching Server scope', () => {
  const root = render(<Control />); expect(screen.getByLabelText('Question draft')).toBeDisabled();
  root.rerender(view()); expect(screen.getByLabelText('Question draft')).toBeEnabled();
  for (const control of [<Control key="slug" slug="another" />, <Control key="id" id={43} />, <Control key="locale" locale="ja" />]) {
    root.rerender(view({}, control)); expect(screen.getByLabelText('Question draft')).toBeDisabled();
  }
  expect(refresh).not.toHaveBeenCalled();
});

it('hides and pauses retained draft on blur, revealing only a committed fresh Server view', async () => {
  const root = render(view()); const input = screen.getByLabelText('Question draft');
  fireEvent.change(input, { target: { value: 'Retained draft' } });
  fireEvent.blur(window); expect(input).not.toBeVisible(); expect(input).toBeDisabled();
  fireEvent.focus(window); await act(async () => { await Promise.resolve(); });
  expect(refresh).toHaveBeenCalledTimes(1); expect(input).not.toBeVisible();
  root.rerender(view({ snapshot: 'fresh' }));
  expect(input).toBeVisible(); expect(input).toBeEnabled(); expect(input).toHaveValue('Retained draft');
});

it('ignores repeated visibility events and rechecks after a fresh snapshot received while hidden', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get');
  const root = render(view());
  fireEvent(document, new Event('visibilitychange')); fireEvent(document, new Event('visibilitychange'));
  expect(refresh).not.toHaveBeenCalled();
  hidden.mockReturnValue(true); fireEvent(document, new Event('visibilitychange'));
  root.rerender(view({ snapshot: 'hidden-fresh' }));
  expect(screen.getByLabelText('Question draft')).toBeDisabled();
  hidden.mockReturnValue(false); fireEvent(document, new Event('visibilitychange')); fireEvent(document, new Event('visibilitychange'));
  await act(async () => { await Promise.resolve(); });
  expect(refresh).toHaveBeenCalledTimes(1); expect(screen.getByLabelText('Question draft')).toBeDisabled();
  root.rerender(view({ snapshot: 'visible-fresh' }));
  expect(screen.getByLabelText('Question draft')).toBeEnabled();
});

it('keeps an initially hidden shared view unavailable until a visible Server recheck', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const root = render(view()); expect(screen.getByLabelText('Question draft')).not.toBeVisible();
  hidden.mockReturnValue(false); fireEvent(document, new Event('visibilitychange'));
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByLabelText('Question draft')).toBeDisabled();
  root.rerender(view({ snapshot: 'fresh' })); expect(screen.getByLabelText('Question draft')).toBeVisible();
});

it('keeps failed checks hidden and retries without admitting on promise completion', async () => {
  refresh.mockRejectedValueOnce(new Error('Upstream diagnostic'));
  const root = render(view()); fireEvent(window, new Event(SESSION_CHECK_EVENT));
  expect(await screen.findByRole('alert')).toHaveTextContent('Shared check failed');
  expect(screen.queryByText('Upstream diagnostic')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Question draft')).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry shared link' }));
  await act(async () => { await Promise.resolve(); });
  expect(refresh).toHaveBeenCalledTimes(2); expect(screen.getByLabelText('Question draft')).toBeDisabled();
  root.rerender(view({ snapshot: 'retry-fresh' })); expect(screen.getByLabelText('Question draft')).toBeEnabled();
});

it('ignores an obsolete failure after a fresh snapshot has already committed', async () => {
  const pending = deferred(); refresh.mockReturnValue(pending.promise);
  const root = render(view()); fireEvent(window, new Event(SESSION_CHECK_EVENT));
  root.rerender(view({ snapshot: 'fresh' }));
  await act(async () => { pending.reject(new Error('Late failure')); });
  expect(screen.getByLabelText('Question draft')).toBeVisible(); expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it.each(['slug', 'courseId', 'locale'] as const)('does not revive an obsolete %s lifetime after returning to the original scope', async field => {
  const pending = deferred(); refresh.mockReturnValue(pending.promise);
  const root = render(view()); fireEvent.change(screen.getByLabelText('Question draft'), { target: { value: 'Old scope' } });
  fireEvent(window, new Event(SESSION_CHECK_EVENT));
  const next = field === 'slug' ? { slug: 'another' } : field === 'courseId' ? { courseId: 43 } : { locale: 'ja' as const };
  root.rerender(view({ ...next, snapshot: 'different' })); root.rerender(view({ snapshot: 'returned' }));
  await act(async () => { pending.reject(new Error('Obsolete scope')); });
  expect(screen.getByLabelText('Question draft')).toBeEnabled(); expect(screen.getByLabelText('Question draft')).toHaveValue('');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('checks persisted restoration and authentication notifications without fetching on unrelated storage events', async () => {
  const root = render(view());
  fireEvent(window, new PageTransitionEvent('pageshow', { persisted: false }));
  fireEvent(window, new StorageEvent('storage', { key: 'other' })); expect(refresh).not.toHaveBeenCalled();
  fireEvent(window, new PageTransitionEvent('pagehide', { persisted: true }));
  expect(screen.getByLabelText('Question draft')).not.toBeVisible();
  fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
  await act(async () => { await Promise.resolve(); });
  expect(refresh).toHaveBeenCalledTimes(1);
  root.rerender(view({ snapshot: 'restored' }));
  fireEvent(window, new Event(SESSION_CHANGING_EVENT)); expect(screen.getByLabelText('Question draft')).toBeDisabled();
  fireEvent(window, new StorageEvent('storage', { key: 'better-auth.message' }));
  await act(async () => { await Promise.resolve(); }); expect(refresh).toHaveBeenCalledTimes(2);
});

it('shares the pending refresh across BFCache return events but rechecks a new suspension or auth change', async () => {
  const pending = deferred(); refresh.mockReturnValue(pending.promise);
  const hidden = vi.spyOn(document, 'hidden', 'get');
  render(view());
  fireEvent(window, new PageTransitionEvent('pagehide', { persisted: true }));
  hidden.mockReturnValue(true); fireEvent(document, new Event('visibilitychange'));
  hidden.mockReturnValue(false); fireEvent(document, new Event('visibilitychange'));
  fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
  fireEvent.focus(window);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Question draft')).not.toBeVisible();
  fireEvent(window, new StorageEvent('storage', { key: 'better-auth.message' }));
  expect(refresh).toHaveBeenCalledTimes(2);
  fireEvent.blur(window); fireEvent.focus(window);
  expect(refresh).toHaveBeenCalledTimes(3);
  await act(async () => { pending.resolve(); });
  expect(screen.getByLabelText('Question draft')).not.toBeVisible();
});

it('does not let an older failed check replace a newer pending check', async () => {
  const first = deferred(), second = deferred(); refresh.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  render(view()); fireEvent(window, new Event(SESSION_CHECK_EVENT)); fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await act(async () => { first.reject(new Error('Old failure')); });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument(); expect(screen.getByRole('status')).toBeVisible();
  await act(async () => { second.reject(new Error('Current failure')); });
  expect(screen.getByRole('alert')).toBeVisible();
});

it('times out a held revalidation and clears pending timers when unmounted', async () => {
  vi.useFakeTimers(); refresh.mockReturnValue(new Promise(() => {}));
  const root = render(view()); fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(screen.getByRole('alert')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry shared link' }));
  root.unmount(); expect(vi.getTimerCount()).toBe(0);
});
