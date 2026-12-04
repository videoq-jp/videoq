import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { Course, VideoListItem } from '@videoq/trpc';
import CourseLibraryPickerIsland from './CourseLibraryPickerIsland';
import type { CourseLibraryPickerIslandProps } from './course-library-picker-contract';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
const { session, language, listeners, clients } = vi.hoisted(() => {
  const session: { isPending: boolean; data: { user: { id: string } } | null } = { isPending: false, data: { user: { id: 'member' } } };
  return { session, language: { value: 'en' }, listeners: new Set<() => void>(), clients: vi.fn() };
});
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('../components/auth/AuthProvider', () => ({ AuthProvider: ({ children, initialQueryClient }: { children: ReactNode; initialQueryClient: QueryClient }) => {
  clients(initialQueryClient); return <QueryClientProvider client={initialQueryClient}>{children}</QueryClientProvider>;
} }));
vi.mock('../i18n/config', () => ({ default: { get language() { return language.value; }, addResourceBundle: vi.fn(), on: (_: string, callback: () => void) => { listeners.add(callback); }, off: (_: string, callback: () => void) => { listeners.delete(callback); }, changeLanguage: vi.fn().mockResolvedValue(undefined) } }));
const video = (id: number): VideoListItem => ({ id, title: `Video ${id}`, description: `Description ${id}`, file: null, uploaded_at: '2026-09-23T00:00:00Z', status: 'completed', source_type: 'uploaded', tags: [] });
const course: Course = { id: 42, name: 'Course', description: '', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 1, videos: [{ ...video(1), order: 0 }], access_role: 'owner' };
const read = vi.fn(), list = vi.fn(), add = vi.fn();
const props: CourseLibraryPickerIslandProps = { subject: 'member', courseId: 42, locale: 'en', open: true, admitted: true, loading: <p role="status">Loading picker data</p>, failure: <p role="alert">Picker unavailable</p>, onClose: vi.fn(), onSaved: vi.fn().mockResolvedValue(undefined) };
beforeEach(() => {
  session.isPending = false; session.data = { user: { id: 'member' } }; language.value = 'en'; listeners.clear(); clients.mockReset();
  read.mockReset().mockResolvedValue(course); list.mockReset().mockResolvedValue({ data: [video(1), video(2)], meta: { total: 2, limit: 24, offset: 0 } }); add.mockReset().mockResolvedValue({ message: 'Added', added_count: 1, skipped_count: 0 });
  vi.mocked(props.onClose).mockReset(); vi.mocked(props.onSaved).mockReset().mockResolvedValue(undefined);
  globalThis.__setTrpcHandler('courses.get', read); globalThis.__setTrpcHandler('videos.list', list); globalThis.__setTrpcHandler('memberships.addVideos', add);
  globalThis.__setTrpcHandler('tags.list', () => ({ data: [], meta: { total: 0, limit: 100, offset: 0 } }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('fetches the private course only after matching identity and uses the complete original picker to add videos', async () => {
  render(<CourseLibraryPickerIsland {...props} />);
  const choice = await screen.findByRole('checkbox', { name: 'Video 2 Description 2' });
  expect(screen.queryByRole('checkbox', { name: 'Video 1 Description 1' })).not.toBeInTheDocument();
  fireEvent.click(choice); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.add' }));
  await waitFor(() => expect(add).toHaveBeenCalledExactlyOnceWith({ courseId: 42, videoIds: [2] }));
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1)); await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
  expect(read).toHaveBeenCalledWith({ id: 42 });
});
it('waits for the verified expected identity and requests a root check on a mismatch', async () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try {
    session.isPending = true; const root = render(<CourseLibraryPickerIsland {...props} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading picker data'); expect(read).not.toHaveBeenCalled();
    session.isPending = false; session.data = { user: { id: 'another' } }; root.rerender(<CourseLibraryPickerIsland {...props} />);
    expect(check).toHaveBeenCalledTimes(1); expect(read).not.toHaveBeenCalled();
    root.rerender(<CourseLibraryPickerIsland {...props} />); expect(check).toHaveBeenCalledTimes(1);
    session.data = { user: { id: 'member' } }; root.rerender(<CourseLibraryPickerIsland {...props} />);
    await screen.findByRole('checkbox', { name: 'Video 2 Description 2' });
    session.data = null; root.rerender(<CourseLibraryPickerIsland {...props} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(check).toHaveBeenCalledTimes(2);
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('retains original search and selection while admission is suspended and prevents submission', async () => {
  const root = render(<CourseLibraryPickerIsland {...props} />);
  const choice = await screen.findByRole('checkbox', { name: 'Video 2 Description 2' }), input = screen.getByRole('textbox', { name: 'videos.courseDetail.searchPlaceholder' });
  fireEvent.click(choice); fireEvent.change(input, { target: { value: 'Video 2' } }); const submit = screen.getByRole('button', { name: 'videos.courseDetail.add' });
  const cache = clients.mock.calls[0][0]; root.rerender(<CourseLibraryPickerIsland {...props} admitted={false} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(input).toBeDisabled(); expect(submit).toBeDisabled(); fireEvent.click(submit); expect(add).not.toHaveBeenCalled();
  root.rerender(<CourseLibraryPickerIsland {...props} />); await screen.findByRole('dialog');
  expect(screen.getByRole('textbox', { name: 'videos.courseDetail.searchPlaceholder' })).toBe(input); expect(input).toHaveValue('Video 2'); expect(choice).toBeChecked();
  expect(clients.mock.calls.every(call => call[0] === cache)).toBe(true);
});
it('retains the original skipped-membership notification after a successful add', async () => {
  add.mockResolvedValueOnce({ message: 'Added', added_count: 0, skipped_count: 1 });
  render(<CourseLibraryPickerIsland {...props} />); fireEvent.click(await screen.findByRole('checkbox', { name: 'Video 2 Description 2' })); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.add' }));
  await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1)); expect(await screen.findByRole('status')).toHaveTextContent('videos.courseDetail.addResult');
});
it.each([{ ...course, access_role: 'member' as const }, { ...course, id: 43 }])('does not mount a writable picker for a denied or mismatched course %#', async result => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try {
    read.mockResolvedValueOnce(result); render(<CourseLibraryPickerIsland {...props} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Picker unavailable'); expect(list).not.toHaveBeenCalled(); expect(add).not.toHaveBeenCalled();
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('uses a recoverable failure instead of an empty picker on a course outage', async () => {
  read.mockRejectedValueOnce(new Error('private upstream diagnostic')); render(<CourseLibraryPickerIsland {...props} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Picker unavailable'); expect(screen.queryByText('private upstream diagnostic')).not.toBeInTheDocument(); expect(list).not.toHaveBeenCalled();
});
it('does not fetch a never-opened or currently unadmitted picker', () => {
  const root = render(<CourseLibraryPickerIsland {...props} open={false} />); expect(read).not.toHaveBeenCalled(); expect(list).not.toHaveBeenCalled();
  root.rerender(<CourseLibraryPickerIsland {...props} admitted={false} />); expect(read).not.toHaveBeenCalled(); expect(list).not.toHaveBeenCalled();
});
it('waits for the requested locale before exposing the dialog and unsubscribes on unmount', async () => {
  const root = render(<CourseLibraryPickerIsland {...props} locale="ja" />); expect(read).not.toHaveBeenCalled();
  act(() => { language.value = 'ja'; for (const changed of listeners) changed(); }); await screen.findByRole('dialog');
  root.unmount(); expect(listeners.size).toBe(0);
});

it('closes a nested tag manager during admission checks without reopening it over the restored picker', async () => {
  globalThis.__setTrpcHandler('tags.list', () => ({ data: [{ id: 2, name: 'Science', color: 'blue', video_count: 2 }], meta: { total: 1, limit: 100, offset: 0 } }));
  const root = render(<CourseLibraryPickerIsland {...props} />); await screen.findByRole('checkbox', { name: 'Video 2 Description 2' });
  fireEvent.click(await screen.findByRole('button', { name: 'tags.management.title' })); await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));
  root.rerender(<CourseLibraryPickerIsland {...props} admitted={false} />); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  root.rerender(<CourseLibraryPickerIsland {...props} />); await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
  expect(screen.getByRole('dialog')).toHaveAccessibleName('videos.courseDetail.pickFromLibrary');
});

it('retains a pending addition and its selection across a failed background course refresh', async () => {
  let finish!: () => void; add.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ message: 'Added', added_count: 1, skipped_count: 0 }); }));
  const root = render(<CourseLibraryPickerIsland {...props} />); const choice = await screen.findByRole('checkbox', { name: 'Video 2 Description 2' });
  fireEvent.click(choice); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.add' })); await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
  read.mockRejectedValueOnce(new Error('background unavailable')); root.rerender(<CourseLibraryPickerIsland {...props} admitted={false} />); root.rerender(<CourseLibraryPickerIsland {...props} />);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  await waitFor(() => expect((clients.mock.calls[0][0] as QueryClient).getQueryCache().getAll().some(query => query.state.status === 'error')).toBe(true));
  await screen.findByRole('dialog'); expect(choice).toBeChecked();
  expect(screen.getByRole('button', { name: 'videos.courseDetail.adding' })).toBeDisabled(); expect(screen.getByRole('button', { name: 'common.actions.cancel' })).toBeDisabled();
  expect(screen.queryByText('Picker unavailable')).not.toBeInTheDocument(); await act(async () => { finish(); });
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1)); expect(add).toHaveBeenCalledTimes(1);
});
