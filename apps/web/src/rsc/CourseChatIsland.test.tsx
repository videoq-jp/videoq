import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { Course } from '@videoq/trpc';
import CourseChatIsland from './CourseChatIsland';
import type { CourseChatIslandProps } from './course-chat-contract';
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
const read = vi.fn();
const props: CourseChatIslandProps = { subject: 'member', courseId: 42, locale: 'en', admitted: true, canManage: true, loading: <p role="status">Loading chat</p>, failure: <p role="alert">Chat unavailable</p>, onVideoPlay: vi.fn(), onComposerFocus: vi.fn() };
beforeEach(() => {
  session.isPending = false; session.data = { user: { id: 'member' } }; language.value = 'en'; listeners.clear(); clients.mockReset();
  read.mockReset().mockResolvedValue(course); globalThis.__setMockLanguage('en'); globalThis.__setTrpcHandler('courses.get', read);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('uses the original chat composer and preserves its draft through admission pause', async () => {
  const root = render(<CourseChatIsland {...props} />); const input = await screen.findByLabelText('chat.placeholder');
  fireEvent.change(input, { target: { value: 'Draft' } }); root.rerender(<CourseChatIsland {...props} admitted={false} />);
  expect(input).toBeDisabled(); expect(input).toHaveValue('Draft'); root.rerender(<CourseChatIsland {...props} />);
  await waitFor(() => expect(input).toBeEnabled()); expect(screen.getByLabelText('chat.placeholder')).toBe(input); expect(input).toHaveValue('Draft');
});
it('does not query before expected identity or admission', () => {
  const root = render(<CourseChatIsland {...props} admitted={false} />); expect(read).not.toHaveBeenCalled();
  session.data = null; root.rerender(<CourseChatIsland {...props} />); expect(read).not.toHaveBeenCalled();
});
it('allows a course member to chat without owner history', async () => {
  read.mockResolvedValueOnce({ ...course, access_role: 'member' }); render(<CourseChatIsland {...props} canManage={false} />);
  await screen.findByLabelText('chat.placeholder'); expect(screen.queryByRole('button', { name: 'chat.history' })).not.toBeInTheDocument();
});
it('rejects mismatched course identity', async () => {
  read.mockResolvedValueOnce({ ...course, id: 43 }); render(<CourseChatIsland {...props} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Chat unavailable'); expect(screen.queryByLabelText('chat.placeholder')).not.toBeInTheDocument();
});
it('clears the old draft and cache when course scope changes', async () => {
  const root = render(<CourseChatIsland {...props} />); fireEvent.change(await screen.findByLabelText('chat.placeholder'), { target: { value: 'Old draft' } });
  read.mockResolvedValue({ ...course, id: 43 }); root.rerender(<CourseChatIsland {...props} courseId={43} />);
  await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).toHaveValue(''));
});

it('adopts the prepared composer draft once and never overwrites subsequent typing', async () => {
  const root = render(<CourseChatIsland {...props} initialInput="Prepared draft" />); const input = await screen.findByLabelText('chat.placeholder');
  expect(input).toHaveValue('Prepared draft'); fireEvent.change(input, { target: { value: 'Continued typing' } });
  root.rerender(<CourseChatIsland {...props} initialInput="Old snapshot" />); expect(input).toHaveValue('Continued typing');
  root.rerender(<CourseChatIsland {...props} admitted={false} initialInput="Old snapshot" />); expect(input).toHaveValue('Continued typing');
});
