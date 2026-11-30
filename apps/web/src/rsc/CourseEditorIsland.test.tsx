import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { Course } from '@videoq/trpc';
import CourseEditorIsland from './CourseEditorIsland';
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
vi.mock('../i18n/config', () => ({ default: { get language() { return language.value; }, on: (_: string, callback: () => void) => { listeners.add(callback); }, off: (_: string, callback: () => void) => { listeners.delete(callback); }, changeLanguage: vi.fn().mockResolvedValue(undefined) } }));
const course: Course = { id: 42, name: 'Original course', description: 'Original description', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 0, videos: [], access_role: 'owner' };
const read = vi.fn(), update = vi.fn();
const props: CourseDialogIslandProps = { subject: 'member', courseId: 42, locale: 'en', open: true, admitted: true, loading: <p role="status">Loading editor</p>, failure: <p role="alert">Editor unavailable</p>, onClose: vi.fn(), onSaved: vi.fn().mockResolvedValue(undefined) };
beforeEach(() => {
  session.isPending = false; session.data = { user: { id: 'member' } }; language.value = 'en'; listeners.clear(); clients.mockReset();
  read.mockReset().mockResolvedValue(course); update.mockReset().mockImplementation(patch => ({ ...course, ...patch }));
  vi.mocked(props.onClose).mockReset(); vi.mocked(props.onSaved).mockReset().mockResolvedValue(undefined);
  globalThis.__setTrpcHandler('courses.get', read); globalThis.__setTrpcHandler('courses.update', update);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('fetches current metadata only on open and sends only the changed original draft fields', async () => {
  render(<CourseEditorIsland {...props} />);
  const name = await screen.findByLabelText('videos.courses.nameLabel'); expect(name).toHaveValue('Original course');
  fireEvent.change(name, { target: { value: 'Renamed course' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  await waitFor(() => expect(update).toHaveBeenCalledExactlyOnceWith({ id: 42, name: 'Renamed course' }));
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1)); expect(props.onClose).toHaveBeenCalledTimes(1);
});
it('keeps the original blank-name validation and avoids a write for unchanged metadata', async () => {
  render(<CourseEditorIsland {...props} />); const name = await screen.findByLabelText('videos.courses.nameLabel');
  fireEvent.change(name, { target: { value: '   ' } }); expect(screen.getByRole('button', { name: 'common.actions.save' })).toBeDisabled();
  fireEvent.change(name, { target: { value: 'Original course' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1)); expect(update).not.toHaveBeenCalled();
});
it('retains the draft and original inline error after failure, then retries the same patch', async () => {
  update.mockRejectedValueOnce(new Error('Update unavailable'));
  render(<CourseEditorIsland {...props} />); const description = await screen.findByLabelText('videos.courses.descriptionLabel');
  fireEvent.change(description, { target: { value: 'New description' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Update unavailable'); expect(description).toHaveValue('New description'); expect(props.onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' })); await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
  expect(update).toHaveBeenCalledTimes(2); expect(update.mock.calls[1]).toEqual([{ id: 42, description: 'New description' }]);
});
it('retains input and its private cache during admission checks while disabling save', async () => {
  const root = render(<CourseEditorIsland {...props} />), name = await screen.findByLabelText('videos.courses.nameLabel'), cache = clients.mock.calls[0][0];
  fireEvent.change(name, { target: { value: 'Draft' } }); root.rerender(<CourseEditorIsland {...props} admitted={false} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(name).toBeDisabled();
  root.rerender(<CourseEditorIsland {...props} />); await screen.findByRole('dialog'); expect(screen.getByLabelText('videos.courses.nameLabel')).toBe(name); expect(name).toHaveValue('Draft');
  expect(clients.mock.calls.every(call => call[0] === cache)).toBe(true); expect(update).not.toHaveBeenCalled();
});
it('clears cancelled drafts when editing is reopened and uses current metadata', async () => {
  const root = render(<CourseEditorIsland {...props} />), name = await screen.findByLabelText('videos.courses.nameLabel');
  fireEvent.change(name, { target: { value: 'Discard me' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.cancel' })); expect(props.onClose).toHaveBeenCalledTimes(1);
  root.rerender(<CourseEditorIsland {...props} open={false} />); root.rerender(<CourseEditorIsland {...props} />); await screen.findByRole('dialog'); expect(name).toHaveValue('Original course'); expect(update).not.toHaveBeenCalled();
});
it('waits for expected identity before any private query and requests root verification on mismatch', async () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try {
    session.isPending = true; const root = render(<CourseEditorIsland {...props} />); expect(read).not.toHaveBeenCalled();
    session.isPending = false; session.data = { user: { id: 'another' } }; root.rerender(<CourseEditorIsland {...props} />); expect(check).toHaveBeenCalledTimes(1); expect(read).not.toHaveBeenCalled();
    session.data = { user: { id: 'member' } }; root.rerender(<CourseEditorIsland {...props} />); await screen.findByRole('dialog');
    session.data = null; root.rerender(<CourseEditorIsland {...props} />); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(check).toHaveBeenCalledTimes(2);
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it.each([{ ...course, access_role: 'member' as const }, { ...course, id: 43 }])('rejects a non-manageable or mismatched course %#', async result => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try { read.mockResolvedValueOnce(result); render(<CourseEditorIsland {...props} />); expect(await screen.findByRole('alert')).toHaveTextContent('Editor unavailable'); expect(update).not.toHaveBeenCalled(); await waitFor(() => expect(check).toHaveBeenCalledTimes(1)); }
  finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('shows recoverable sanitized loading errors and does not fetch closed or unadmitted editors', async () => {
  const root = render(<CourseEditorIsland {...props} open={false} />); expect(read).not.toHaveBeenCalled();
  root.rerender(<CourseEditorIsland {...props} admitted={false} />); expect(read).not.toHaveBeenCalled();
  read.mockRejectedValueOnce(new Error('private diagnostic')); root.rerender(<CourseEditorIsland {...props} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Editor unavailable'); expect(screen.queryByText('private diagnostic')).not.toBeInTheDocument();
});
it('keeps one save pending, blocks cancellation and ignores a late completion after unmount', async () => {
  let finish!: () => void; update.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ ...course, name: 'New' }); }));
  const root = render(<CourseEditorIsland {...props} />); fireEvent.change(await screen.findByLabelText('videos.courses.nameLabel'), { target: { value: 'New' } });
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' })); await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: 'common.actions.saving' })).toBeDisabled(); expect(screen.getByRole('button', { name: 'common.actions.cancel' })).toBeDisabled();
  root.unmount(); await act(async () => { finish(); }); expect(props.onSaved).not.toHaveBeenCalled(); expect(props.onClose).not.toHaveBeenCalled();
});
it('waits for the requested locale and disposes its language subscription', async () => {
  const root = render(<CourseEditorIsland {...props} locale="ja" />); expect(read).not.toHaveBeenCalled();
  act(() => { language.value = 'ja'; for (const changed of listeners) changed(); }); await screen.findByRole('dialog'); root.unmount(); expect(listeners.size).toBe(0);
});

it('keeps the original form and pending-save lock across a failed background course refresh', async () => {
  let finish!: () => void; update.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ ...course, name: 'New' }); }));
  const root = render(<CourseEditorIsland {...props} />); const name = await screen.findByLabelText('videos.courses.nameLabel');
  fireEvent.change(name, { target: { value: 'New' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(1)); read.mockRejectedValueOnce(new Error('background unavailable'));
  root.rerender(<CourseEditorIsland {...props} admitted={false} />); root.rerender(<CourseEditorIsland {...props} />);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  await waitFor(() => expect((clients.mock.calls[0][0] as QueryClient).getQueryCache().getAll().some(query => query.state.status === 'error')).toBe(true));
  await screen.findByRole('dialog');
  expect(screen.getByLabelText('videos.courses.nameLabel')).toBe(name); expect(name).toHaveValue('New');
  expect(screen.getByRole('button', { name: 'common.actions.saving' })).toBeDisabled(); expect(screen.getByRole('button', { name: 'common.actions.cancel' })).toBeDisabled();
  expect(screen.queryByText('Editor unavailable')).not.toBeInTheDocument(); await act(async () => { finish(); });
  await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1)); expect(update).toHaveBeenCalledTimes(1);
});
