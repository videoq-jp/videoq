import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { Course } from '@videoq/trpc';
import CourseParticipantsIsland from './CourseParticipantsIsland';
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
const read = vi.fn(), participants = vi.fn(), invite = vi.fn();
const props: CourseDialogIslandProps = { subject: 'member', courseId: 42, locale: 'en', open: true, admitted: true, loading: <p role="status">Loading participants</p>, failure: <p role="alert">Participants unavailable</p>, onClose: vi.fn(), onSaved: vi.fn().mockResolvedValue(undefined) };
beforeEach(() => {
  session.isPending = false; session.data = { user: { id: 'member' } }; language.value = 'en'; listeners.clear(); clients.mockReset();
  read.mockReset().mockResolvedValue(course); participants.mockReset().mockResolvedValue({ members: [], invitations: [] });
  invite.mockReset().mockResolvedValue({ results: [{ email: 'new@example.com', status: 'queued' }] });
  vi.mocked(props.onSaved).mockReset().mockResolvedValue(undefined);
  globalThis.__setMockLanguage('en'); globalThis.__setTrpcHandler('courses.get', read);
  globalThis.__setTrpcHandler('courseMemberships.participants', participants); globalThis.__setTrpcHandler('courseMemberships.invite', invite);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const input = () => screen.getByLabelText('videos.courseMembers.emailLabel');
it('uses the complete existing invite form and refreshes Server data after success', async () => {
  render(<CourseParticipantsIsland {...props} />); await screen.findByRole('dialog', { name: 'videos.courseMembers.title' });
  fireEvent.change(input(), { target: { value: 'new@example.com' } }); fireEvent.click(screen.getByRole('button', { name: 'videos.courseMembers.invite' }));
  await waitFor(() => expect(invite).toHaveBeenCalledExactlyOnceWith({ courseId: 42, emails: ['new@example.com'] }));
  await waitFor(() => expect(props.onSaved).toHaveBeenCalledTimes(1)); expect(input()).toHaveValue('');
});
it('retains the draft during admission checks and cancels the visible dialog', async () => {
  const root = render(<CourseParticipantsIsland {...props} />); await screen.findByRole('dialog'); const original = input();
  fireEvent.change(original, { target: { value: 'draft@example.com' } }); root.rerender(<CourseParticipantsIsland {...props} admitted={false} />);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(original).toBeDisabled();
  root.rerender(<CourseParticipantsIsland {...props} />); await screen.findByRole('dialog'); expect(input()).toBe(original); expect(input()).toHaveValue('draft@example.com');
});
it('does not fetch when closed, paused, or the expected identity is missing', () => {
  const root = render(<CourseParticipantsIsland {...props} open={false} />); root.rerender(<CourseParticipantsIsland {...props} admitted={false} />);
  session.data = { user: { id: 'other' } }; root.rerender(<CourseParticipantsIsland {...props} />);
  expect(read).not.toHaveBeenCalled(); expect(participants).not.toHaveBeenCalled();
});
it.each([{ ...course, access_role: 'member' as const }, { ...course, id: 43 }])('rejects a non-owner or mismatched course %#', async result => {
  read.mockResolvedValueOnce(result); render(<CourseParticipantsIsland {...props} />); expect(await screen.findByRole('alert')).toHaveTextContent('Participants unavailable'); expect(participants).not.toHaveBeenCalled();
});
it('separates a successful invite from a failed Server refresh', async () => {
  vi.mocked(props.onSaved).mockRejectedValueOnce(new Error('Refresh unavailable')); render(<CourseParticipantsIsland {...props} />); await screen.findByRole('dialog');
  fireEvent.change(input(), { target: { value: 'new@example.com' } }); fireEvent.click(screen.getByRole('button', { name: 'videos.courseMembers.invite' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('common.messages.connectionFailed'); expect(invite).toHaveBeenCalledTimes(1); expect(input()).toHaveValue('');
});

it('requests a root session check when identity changes', () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try { session.data = null; render(<CourseParticipantsIsland {...props} />); expect(check).toHaveBeenCalledTimes(1); expect(read).not.toHaveBeenCalled(); }
  finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});

it('drops a late invite completion after the owner subtree unmounts', async () => {
  let finish!: () => void; invite.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ results: [] }); }));
  const root = render(<CourseParticipantsIsland {...props} />); await screen.findByRole('dialog');
  fireEvent.change(input(), { target: { value: 'new@example.com' } }); fireEvent.click(screen.getByRole('button', { name: 'videos.courseMembers.invite' }));
  await waitFor(() => expect(invite).toHaveBeenCalledTimes(1)); root.unmount(); await act(async () => { finish(); }); expect(props.onSaved).not.toHaveBeenCalled();
});
it('reports an initial course outage without exposing diagnostics', async () => {
  read.mockRejectedValueOnce(new Error('Private diagnostics')); render(<CourseParticipantsIsland {...props} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Participants unavailable'); expect(screen.queryByText('Private diagnostics')).not.toBeInTheDocument(); expect(participants).not.toHaveBeenCalled();
});
