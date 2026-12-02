import { conversationStorageKey } from '../application/conversation-selection';
import { apiClient } from '../lib/api';
import type { TFunction } from 'i18next';
import { ServerCourseChat } from './ServerCourseChat';
import { ChatPanel } from '../components/chat/ChatPanel';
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
  localStorage.clear();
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

it('prepares the original initial chat DOM without reading the course or importing on mount', () => {
  const t = ((key: string) => key) as TFunction;
  const original = render(<ChatPanel courseId={42} showTitle={false} showHistory className="min-h-0 flex-1 border-0" />);
  const normalize = (container: HTMLElement) => {
    const clone = container.cloneNode(true) as HTMLElement;
    for (const node of clone.querySelectorAll('*')) {
      const attrs = [...node.attributes].sort((a, b) => a.name.localeCompare(b.name));
      for (const attr of attrs) node.removeAttribute(attr.name);
      for (const attr of attrs) node.setAttribute(attr.name, attr.value);
    }
    return clone.innerHTML;
  };
  const expected = normalize(original.container); original.unmount(); read.mockClear();
  const prepared = render(<ServerCourseChat subject="member" courseId={42} locale="en" canManage t={t} onVideoPlay={vi.fn()} onComposerFocus={vi.fn()} />);
  expect(normalize(prepared.container)).toBe(expected); expect(read).not.toHaveBeenCalled();
});
it('hands the prepared history action to the complete original chat history', async () => {
  const history = vi.fn().mockResolvedValue({ data: [], meta: { total: 0, limit: 100, offset: 0 } });
  globalThis.__setTrpcHandler('chat.history', history);
  const t = ((key: string) => key) as TFunction;
  render(<ServerCourseChat subject="member" courseId={42} locale="en" canManage t={t} onVideoPlay={vi.fn()} onComposerFocus={vi.fn()} />);
  expect(history).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'chat.history' }));
  await waitFor(() => expect(history).toHaveBeenCalledExactlyOnceWith({ courseId: 42, limit: 100, offset: 0 }));
  expect(screen.getByRole('button', { name: 'chat.history' })).toHaveAttribute('aria-pressed', 'true');
});

it('sends a prepared Enter question through the full original ChatPanel once', async () => {
  const stream = vi.spyOn(apiClient, 'chatStream').mockImplementation(async function* () {
    yield { type: 'text_delta', segmentIndex: 0, text: 'Answer' };
    yield { type: 'done', chat_log_id: 42, feedback: null };
  });
  const t = ((key: string) => key) as TFunction;
  render(<ServerCourseChat subject="member" courseId={42} locale="en" canManage t={t} onVideoPlay={vi.fn()} onComposerFocus={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('chat.placeholder'), { target: { value: 'Prepared question' } });
  fireEvent.keyDown(screen.getByLabelText('chat.placeholder'), { key: 'Enter' });
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(1));
  expect(stream.mock.calls[0][0].messages).toEqual([{ role: 'user', content: 'Prepared question' }]);
  expect(stream.mock.calls[0][0].course_id).toBe(42);
  await waitFor(() => expect(screen.getByLabelText('chat.placeholder')).toHaveValue(''));
});

it('restores a saved private conversation on mount without requiring composer interaction', async () => {
  const id = '12345678-1234-4234-8234-123456789012';
  localStorage.setItem(conversationStorageKey('member', 42), JSON.stringify({ selected: { id, restore: true }, knownIds: [id] }));
  const detail = vi.fn().mockResolvedValue({ turns: [], hasMore: false, isGenerating: false });
  globalThis.__setTrpcHandler('chat.conversation', detail);
  const t = ((key: string) => key) as TFunction;
  render(<ServerCourseChat subject="member" courseId={42} locale="en" canManage t={t} onVideoPlay={vi.fn()} onComposerFocus={vi.fn()} />);
  await waitFor(() => expect(detail).toHaveBeenCalledTimes(1));
  expect(detail.mock.calls[0][0]).toMatchObject({ courseId: 42, conversationId: id, limit: 50 });
});
it('ignores another user saved conversation until this user interacts', async () => {
  const id = '12345678-1234-4234-8234-123456789012';
  localStorage.setItem(conversationStorageKey('other-user', 42), JSON.stringify({ selected: { id, restore: true }, knownIds: [id] }));
  const t = ((key: string) => key) as TFunction;
  render(<ServerCourseChat subject="member" courseId={42} locale="en" canManage t={t} onVideoPlay={vi.fn()} onComposerFocus={vi.fn()} />);
  expect(read).not.toHaveBeenCalled(); expect(screen.getByLabelText('chat.placeholder')).toBeEnabled();
});
