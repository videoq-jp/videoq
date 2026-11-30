import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import SharedCourseChatIsland from './SharedCourseChatIsland';
import { SharedInteractionAdmission } from './shared-interaction-admission';
import { apiClient } from '../lib/api';
const { session } = vi.hoisted(() => ({ session: { isPending: false, data: null as { user: { id: string } } | null, error: null } }));
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('../i18n/config', () => ({ default: { language: 'en', on: vi.fn(), off: vi.fn(), changeLanguage: vi.fn() } }));
vi.mock('../components/common/FeedbackProvider', () => ({ FeedbackProvider: ({ children }: { children: ReactNode }) => children }));
const scope = { slug: 'public-course', courseId: 42, locale: 'en' as const, subject: null as string | null };
const play = vi.fn(), focus = vi.fn(), sharedRead = vi.fn(), privateRead = vi.fn();
function View({ ready = true, subject = null }: { ready?: boolean; subject?: string | null }) {
  return <SharedInteractionAdmission value={{ ...scope, subject, ready }}><SharedCourseChatIsland {...scope} subject={subject}
    loading={<p>Loading</p>} failure={<p>Unavailable</p>} onVideoPlay={play} onComposerFocus={focus} />
  </SharedInteractionAdmission>;
}
beforeEach(() => {
  localStorage.clear(); session.isPending = false; session.data = null;
  globalThis.__setMockLanguage('en'); sharedRead.mockReset(); privateRead.mockReset();
  globalThis.__setTrpcHandler('courses.shared', sharedRead); globalThis.__setTrpcHandler('courses.get', privateRead);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('mounts the original public composer without refetching full course records and preserves paused drafts', async () => {
  const root = render(<View />), input = await screen.findByLabelText('chat.placeholder');
  fireEvent.change(input, { target: { value: 'Public draft' } }); root.rerender(<View ready={false} />);
  expect(input).toBeDisabled(); root.rerender(<View />); expect(input).toHaveValue('Public draft'); expect(input).toBeEnabled();
  expect(sharedRead).not.toHaveBeenCalled(); expect(privateRead).not.toHaveBeenCalled();
});
it('sends through the original stream once with the shared access token', async () => {
  const stream = vi.spyOn(apiClient, 'chatStream').mockImplementation(async function* () { yield { type: 'done', chat_log_id: 42, feedback: null }; });
  render(<View />); const input = await screen.findByLabelText('chat.placeholder');
  fireEvent.change(input, { target: { value: 'Public question' } }); fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(1));
  expect(stream.mock.calls[0][0]).toMatchObject({ course_id: 42, messages: [{ role: 'user', content: 'Public question' }] });
  expect(JSON.stringify(stream.mock.calls[0])).toContain('public-course');
  expect(sharedRead).not.toHaveBeenCalled(); expect(privateRead).not.toHaveBeenCalled();
});
it('drops an anonymous draft when the verified owner changes', async () => {
  const root = render(<View />); fireEvent.change(await screen.findByLabelText('chat.placeholder'), { target: { value: 'Guest draft' } });
  session.data = { user: { id: 'member' } }; root.rerender(<View />); expect(screen.queryByLabelText('chat.placeholder')).not.toBeInTheDocument();
  root.rerender(<View subject="member" />); expect(await screen.findByLabelText('chat.placeholder')).toHaveValue('');
});
