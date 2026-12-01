import type { ReactNode } from 'react';
import { useLayoutEffect, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import { SharedInteractionIsland } from './SharedInteractionIsland';
import { SharedInteractionAdmission } from './shared-interaction-admission';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import SharedCourseChatIsland from './SharedCourseChatIsland';
import SharedCourseQaIsland from './SharedCourseQaIsland';
const { session, chat, qa } = vi.hoisted(() => ({
  session: { isPending: false, data: null as { user: { id: string } } | null, error: null as { status: number } | null },
  chat: vi.fn(), qa: vi.fn(),
}));
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('../i18n/config', () => ({ default: { language: 'en', on: vi.fn(), off: vi.fn(), changeLanguage: vi.fn() } }));
vi.mock('../components/common/FeedbackProvider', () => ({ FeedbackProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('../components/chat/ChatPanel', () => ({ ChatPanel: (props: unknown) => { chat(props); return <p>Original chat</p>; } }));
vi.mock('../components/video/qa/CourseQaPanel', () => ({ CourseQaPanel: (props: unknown) => { qa(props); return <p>Original QA</p>; } }));
const scope = { slug: 'share-a', courseId: 42, locale: 'en' as const, subject: null as string | null };
const props = { ...scope, loading: <p>Loading</p>, failure: <p>Unavailable</p> };
let cache: QueryClient;
function Probe({ admitted }: { admitted: boolean }) {
  const client = useQueryClient(); useLayoutEffect(() => { cache = client; }, [client]); const [draft, setDraft] = useState('');
  return <input aria-label="Draft" disabled={!admitted} value={draft} onChange={e => setDraft(e.target.value)} />;
}
function View({ subject = null, ready = true, slug = scope.slug, locale = scope.locale }: { subject?: string | null; ready?: boolean; slug?: string; locale?: 'en' }) {
  return <SharedInteractionAdmission value={{ ...scope, subject, slug, locale, ready }}><SharedInteractionIsland {...props} subject={subject} slug={slug} locale={locale}>
    {admitted => <Probe admitted={admitted} />}
  </SharedInteractionIsland></SharedInteractionAdmission>;
}
beforeEach(() => { session.isPending = false; session.data = null; session.error = null; chat.mockReset(); qa.mockReset(); });
afterEach(() => cleanup());
it('fails closed without exact Server interaction admission', () => {
  const root = render(<View ready={false} />); expect(screen.getByLabelText('Draft')).toBeDisabled();
  root.rerender(<View />); expect(screen.getByLabelText('Draft')).toBeEnabled();
});
it('retains a same-owner draft and local cache during admission pause', () => {
  const root = render(<View />), previous = cache, input = screen.getByLabelText('Draft');
  previous.setQueryData(['private'], 'same owner'); fireEvent.change(input, { target: { value: 'Draft' } });
  root.rerender(<View ready={false} />); expect(input).toBeDisabled(); expect(cache).toBe(previous);
  root.rerender(<View />); expect(input).toHaveValue('Draft'); expect(cache.getQueryData(['private'])).toBe('same owner');
});
it('does not reuse an old cache or draft after observed A -> B -> A with stale parent identity', () => {
  session.data = { user: { id: 'A' } }; const root = render(<View subject="A" />), previous = cache;
  previous.setQueryData(['private'], 'A data'); fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'A draft' } });
  session.data = { user: { id: 'B' } }; root.rerender(<View subject="A" />);
  expect(screen.queryByLabelText('Draft')).not.toBeInTheDocument(); expect(previous.getQueryData(['private'])).toBeUndefined();
  session.data = { user: { id: 'A' } }; root.rerender(<View subject="A" />);
  expect(cache).not.toBe(previous); expect(cache.getQueryData(['private'])).toBeUndefined(); expect(screen.getByLabelText('Draft')).toHaveValue('');
});
it('replaces cache and draft after changing the shared capability and returning', () => {
  const root = render(<View />), previous = cache; previous.setQueryData(['private'], 'old');
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'old' } }); root.rerender(<View slug="share-b" />);
  expect(cache).not.toBe(previous); root.rerender(<View />); expect(cache).not.toBe(previous); expect(screen.getByLabelText('Draft')).toHaveValue('');
});
it('does not interpret pending or unavailable session state as a verified visitor', () => {
  session.isPending = true; const root = render(<View />); expect(screen.queryByLabelText('Draft')).not.toBeInTheDocument();
  session.isPending = false; session.error = { status: 500 }; root.rerender(<View />);
  expect(screen.getByText('Unavailable')).toBeVisible(); expect(screen.queryByLabelText('Draft')).not.toBeInTheDocument();
  session.error = null; root.rerender(<View />); expect(screen.getByLabelText('Draft')).toBeEnabled();
});
it('requests root revalidation once for each observed owner mismatch', () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try { session.data = { user: { id: 'B' } }; const root = render(<View subject="A" />); root.rerender(<View subject="A" />);
    expect(check).toHaveBeenCalledTimes(1); expect(screen.queryByLabelText('Draft')).not.toBeInTheDocument();
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('passes the public access contract to original chat and QA and guards citations during pause', () => {
  const play = vi.fn(), focus = vi.fn();
  function Panels({ ready }: { ready: boolean }) { return <SharedInteractionAdmission value={{ ...scope, ready }}>
    <SharedCourseChatIsland {...props} onVideoPlay={play} onComposerFocus={focus} />
    <SharedCourseQaIsland {...props} active videoId={7} videoTitle="Lecture" onVideoPlay={play} />
  </SharedInteractionAdmission>; }
  const root = render(<Panels ready />);
  expect(chat.mock.lastCall![0]).toMatchObject({ courseId: 42, shareToken: 'share-a', showTitle: false, admitted: true });
  expect(qa.mock.lastCall![0]).toMatchObject({ courseId: 42, shareSlug: 'share-a', active: true, admitted: true, videoId: 7 });
  root.rerender(<Panels ready={false} />);
  expect(qa.mock.lastCall![0]).toMatchObject({ active: false, admitted: false });
  chat.mock.lastCall![0].onVideoPlay(7, '0:01'); chat.mock.lastCall![0].onComposerFocus(); qa.mock.lastCall![0].onVideoPlay(7, '0:01');
  expect(play).not.toHaveBeenCalled(); expect(focus).not.toHaveBeenCalled();
});
