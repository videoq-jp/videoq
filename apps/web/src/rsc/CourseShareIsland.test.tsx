import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { Course } from '@videoq/trpc';
import CourseShareIsland from './CourseShareIsland';
import type { CourseDialogIslandProps } from './course-dialog-contract';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
const { session, language, listeners, clients } = vi.hoisted(() => {
  const session: { isPending: boolean; data: { user: { id: string } } | null } = { isPending: false, data: { user: { id: 'member' } } };
  return { session, language: { value: 'en' }, listeners: new Set<() => void>(), clients: vi.fn() };
});
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('../components/auth/AuthProvider', () => ({ AuthProvider: ({ children, initialQueryClient }: { children: ReactNode; initialQueryClient: QueryClient }) => {
  clients(initialQueryClient); return <QueryClientProvider client={initialQueryClient}>{children}</QueryClientProvider>;
} }));
vi.unmock('../lib/i18n');
vi.mock('../i18n/config', () => ({ defaultLocale: 'ja', locales: ['ja', 'en'], default: { get language() { return language.value; }, on: (_: string, callback: () => void) => { listeners.add(callback); }, off: (_: string, callback: () => void) => { listeners.delete(callback); }, changeLanguage: vi.fn().mockResolvedValue(undefined) } }));
const course: Course = { id: 42, name: 'Course', description: '', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 0, videos: [], access_role: 'owner', share_slug: 'current-slug' };
const read = vi.fn(), create = vi.fn(), remove = vi.fn(), copy = vi.fn();
const props: CourseDialogIslandProps = { subject: 'member', courseId: 42, locale: 'en', open: true, admitted: true, loading: <p role="status">Loading sharing</p>, failure: <p role="alert">Sharing unavailable</p>, onClose: vi.fn(), onSaved: vi.fn().mockResolvedValue(undefined) };
beforeEach(() => {
  session.isPending = false; session.data = { user: { id: 'member' } }; language.value = 'en'; listeners.clear(); clients.mockReset();
  read.mockReset().mockResolvedValue(course); create.mockReset().mockImplementation(({ shareSlug }) => ({ share_slug: shareSlug })); remove.mockReset().mockResolvedValue({ success: true }); copy.mockReset().mockResolvedValue(undefined);
  vi.mocked(props.onClose).mockReset(); vi.mocked(props.onSaved).mockReset().mockResolvedValue(undefined);
  globalThis.__setMockLanguage('en'); globalThis.__setTrpcHandler('courses.get', read); globalThis.__setTrpcHandler('courses.createShare', create); globalThis.__setTrpcHandler('courses.deleteShare', remove);
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const input = () => screen.getByLabelText('videos.courseDetail.shareSlugPlaceholder');
it('uses the original sharing form and protected create procedure, updates its link and refreshes Server data', async () => {
  render(<CourseShareIsland {...props} />); await screen.findByRole('dialog', { name: 'videos.courseDetail.share.title' }); expect(input()).toHaveValue('current-slug');
  fireEvent.change(input(), { target: { value: 'new-slug' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  await waitFor(() => expect(create).toHaveBeenCalledExactlyOnceWith({ id: 42, shareSlug: 'new-slug' })); await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1));
  expect(await screen.findByText(/\/share\/new-slug$/)).toBeVisible(); expect(input()).toHaveValue('new-slug');
});
it('keeps the original secure clipboard and copied feedback', async () => {
  render(<CourseShareIsland {...props} />); await screen.findByRole('dialog'); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.copyButton' }));
  await waitFor(() => expect(copy).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/en/share/current-slug`)); expect(await screen.findByRole('button', { name: 'videos.courseDetail.copied' })).toBeVisible();
});
it('uses the existing nested confirmation before disabling the link', async () => {
  render(<CourseShareIsland {...props} />); await screen.findByRole('dialog'); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.disable' }));
  const confirm = await screen.findByRole('dialog', { name: 'confirmations.disableShareLink' }); expect(remove).not.toHaveBeenCalled();
  fireEvent.click(within(confirm).getByRole('button', { name: 'common.actions.disable' })); await waitFor(() => expect(remove).toHaveBeenCalledExactlyOnceWith({ id: 42 }));
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1)); expect(screen.queryByRole('button', { name: 'videos.courseDetail.copyButton' })).not.toBeInTheDocument();
});
it('cancels an outstanding confirmation on admission loss and retains the main draft on return', async () => {
  const root = render(<CourseShareIsland {...props} />); await screen.findByRole('dialog'); const original = input(); fireEvent.change(original, { target: { value: 'My draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.disable' })); await screen.findByRole('dialog', { name: 'confirmations.disableShareLink' }); root.rerender(<CourseShareIsland {...props} admitted={false} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(original).toBeDisabled(); root.rerender(<CourseShareIsland {...props} />);
  await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1)); expect(input()).toBe(original); expect(input()).toHaveValue('My draft'); expect(remove).not.toHaveBeenCalled();
});
it('retains pending create and draft across a failed background course refresh', async () => {
  let finish!: () => void; create.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ share_slug: 'saved-slug' }); }));
  const root = render(<CourseShareIsland {...props} />); await screen.findByRole('dialog'); const original = input(); fireEvent.change(original, { target: { value: 'saved-slug' } });
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' })); await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  read.mockRejectedValueOnce(new Error('Background outage')); root.rerender(<CourseShareIsland {...props} admitted={false} />); root.rerender(<CourseShareIsland {...props} />);
  await waitFor(() => expect((clients.mock.calls[0][0] as QueryClient).getQueryCache().getAll().some(query => query.state.status === 'error')).toBe(true));
  expect(input()).toBe(original); expect(input()).toHaveValue('saved-slug'); expect(screen.getByRole('button', { name: 'videos.courseDetail.generating' })).toBeDisabled(); expect(screen.getByRole('button', { name: 'common.actions.close' })).toBeDisabled();
  await act(async () => { finish(); }); expect(await screen.findByText(/\/share\/saved-slug$/)).toBeVisible(); expect(create).toHaveBeenCalledTimes(1);
});
it('retains original error feedback on failed create and does not automatically retry', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); create.mockRejectedValueOnce(new Error('Slug unavailable'));
  render(<CourseShareIsland {...props} />); await screen.findByRole('dialog'); fireEvent.change(input(), { target: { value: 'draft' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Slug unavailable'); expect(input()).toHaveValue('draft'); expect(create).toHaveBeenCalledTimes(1); expect(props.onSaved).not.toHaveBeenCalled();
});
it('reports a refresh failure separately from a successful write and does not resend it', async () => {
  vi.mocked(props.onSaved).mockRejectedValueOnce(new Error('Refresh failed')); render(<CourseShareIsland {...props} />); await screen.findByRole('dialog');
  fireEvent.change(input(), { target: { value: 'saved-slug' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('common.messages.connectionFailed'); expect(await screen.findByText(/\/share\/saved-slug$/)).toBeVisible(); expect(create).toHaveBeenCalledTimes(1);
});
it('does not query before the expected identity is known and hides old private controls on mismatch', async () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try {
    session.isPending = true; const root = render(<CourseShareIsland {...props} />); expect(read).not.toHaveBeenCalled(); session.isPending = false; session.data = { user: { id: 'another' } }; root.rerender(<CourseShareIsland {...props} />);
    expect(read).not.toHaveBeenCalled(); expect(check).toHaveBeenCalledTimes(1); session.data = { user: { id: 'member' } }; root.rerender(<CourseShareIsland {...props} />); await screen.findByRole('dialog');
    session.data = null; root.rerender(<CourseShareIsland {...props} />); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(check).toHaveBeenCalledTimes(2);
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it.each([{ ...course, access_role: 'member' as const }, { ...course, id: 43 }])('rejects a non-manageable or mismatched course %#', async result => {
  read.mockResolvedValueOnce(result); render(<CourseShareIsland {...props} />); expect(await screen.findByRole('alert')).toHaveTextContent('Sharing unavailable'); expect(create).not.toHaveBeenCalled(); expect(screen.queryByText(/\/share\/current-slug/)).not.toBeInTheDocument();
});
it('does not fetch closed/unadmitted dialogs and reports an initial outage without private diagnostics', async () => {
  const root = render(<CourseShareIsland {...props} open={false} />); expect(read).not.toHaveBeenCalled(); root.rerender(<CourseShareIsland {...props} admitted={false} />); expect(read).not.toHaveBeenCalled();
  read.mockRejectedValueOnce(new Error('Private diagnostic')); root.rerender(<CourseShareIsland {...props} />); expect(await screen.findByRole('alert')).toHaveTextContent('Sharing unavailable'); expect(screen.queryByText('Private diagnostic')).not.toBeInTheDocument();
});
it('drops late completion and refresh callbacks after unmount', async () => {
  let finish!: () => void; create.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ share_slug: 'late-slug' }); }));
  const root = render(<CourseShareIsland {...props} />); await screen.findByRole('dialog'); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' })); await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  root.unmount(); await act(async () => { finish(); }); expect(props.onSaved).not.toHaveBeenCalled();
});
it('waits for the requested locale and disposes the language subscription', async () => {
  const root = render(<CourseShareIsland {...props} locale="ja" />); expect(read).not.toHaveBeenCalled(); act(() => { language.value = 'ja'; for (const changed of listeners) changed(); }); await screen.findByRole('dialog'); root.unmount(); expect(listeners.size).toBe(0);
});

it('copies the original default-locale URL without an English prefix', async () => {
  globalThis.__setMockLanguage('ja'); language.value = 'ja'; render(<CourseShareIsland {...props} locale="ja" />); await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.copyButton' })); await waitFor(() => expect(copy).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/share/current-slug`));
});

it('retains same-owner copy feedback when copying completes after the share dialog closes', async () => {
  let finish!: () => void; copy.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const root = render(<CourseShareIsland {...props} />); await screen.findByRole('dialog'); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.copyButton' }));
  root.rerender(<CourseShareIsland {...props} open={false} />); await act(async () => { finish(); }); root.rerender(<CourseShareIsland {...props} />);
  expect(await screen.findByRole('button', { name: 'videos.courseDetail.copied' })).toBeVisible(); expect(copy).toHaveBeenCalledTimes(1);
});
