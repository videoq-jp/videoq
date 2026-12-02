import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import CourseQaIsland from './CourseQaIsland';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
const { session, received, clients, language, listeners } = vi.hoisted(() => {
  const session: { isPending: boolean; data: { user: { id: string } } | null } = { isPending: false, data: { user: { id: 'member' } } };
  return { session,
  received: vi.fn(), clients: vi.fn(), language: { value: 'ja' }, listeners: new Set<() => void>(),
}; });
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('../components/auth/AuthProvider', () => ({ AuthProvider: ({ children, initialQueryClient }: { children: ReactNode; initialQueryClient: unknown }) => { clients(initialQueryClient); return children; } }));
vi.mock('../components/common/FeedbackProvider', () => ({ FeedbackProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('../i18n/config', () => ({ default: {
  get language() { return language.value; }, on: (_: string, callback: () => void) => { listeners.add(callback); }, off: (_: string, callback: () => void) => { listeners.delete(callback); }, changeLanguage: vi.fn().mockResolvedValue(undefined),
} }));
vi.mock('../components/video/qa/CourseQaPanel', () => ({ CourseQaPanel: (props: { active: boolean; onVideoPlay: (id: number, time: string) => void }) => {
  received(props); return <button onClick={() => props.onVideoPlay(2, '00:01:30')}>Cite question</button>;
} }));
const props = { subject: 'member', courseId: 42, locale: 'ja' as 'ja' | 'en', active: true, admitted: true, videoId: 1, videoTitle: 'Video 1', onVideoPlay: vi.fn() };
beforeEach(() => { session.isPending = false; session.data = { user: { id: 'member' } }; language.value = 'ja'; received.mockReset(); clients.mockReset(); props.onVideoPlay.mockReset(); listeners.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('waits for the expected verified account before mounting private QA and requests a root check for mismatches', () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try {
    session.isPending = true;
    const root = render(<CourseQaIsland {...props} />);
    expect(received).not.toHaveBeenCalled(); expect(check).not.toHaveBeenCalled();
    session.isPending = false; session.data = { user: { id: 'another' } };
    root.rerender(<CourseQaIsland {...props} />);
    expect(received).not.toHaveBeenCalled(); expect(check).toHaveBeenCalledTimes(1);
    root.rerender(<CourseQaIsland {...props} />); expect(check).toHaveBeenCalledTimes(1);
    session.data = { user: { id: 'member' } }; root.rerender(<CourseQaIsland {...props} />);
    expect(screen.getByRole('button', { name: 'Cite question' })).toBeVisible();
    expect(received.mock.lastCall![0]).toMatchObject({ courseId: 42, active: true, videoId: 1, videoTitle: 'Video 1' });
    session.data = null; root.rerender(<CourseQaIsland {...props} />);
    expect(screen.queryByRole('button', { name: 'Cite question' })).not.toBeInTheDocument(); expect(check).toHaveBeenCalledTimes(2);
  } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});

it('keeps its cache and QA instance while disabling query activity and citation playback during root checks', () => {
  const root = render(<CourseQaIsland {...props} />), cache = clients.mock.calls[0][0];
  const button = screen.getByRole('button', { name: 'Cite question' }); fireEvent.click(button);
  expect(props.onVideoPlay).toHaveBeenCalledExactlyOnceWith(2, '00:01:30'); props.onVideoPlay.mockReset();
  root.rerender(<CourseQaIsland {...props} admitted={false} />);
  expect(received.mock.lastCall![0]).toMatchObject({ active: false, admitted: false });
  expect(screen.getByRole('button', { name: 'Cite question' })).toBe(button);
  fireEvent.click(button); expect(props.onVideoPlay).not.toHaveBeenCalled();
  root.rerender(<CourseQaIsland {...props} active={false} />);
  expect(received.mock.lastCall![0]).toMatchObject({ active: false });
  expect(clients.mock.calls.every(call => call[0] === cache)).toBe(true);
});

it('holds the QA view until its locale is ready and releases the language subscription on unmount', () => {
  const root = render(<CourseQaIsland {...props} locale="en" />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading'); expect(received).not.toHaveBeenCalled();
  act(() => { language.value = 'en'; for (const changed of listeners) changed(); });
  expect(screen.getByRole('button', { name: 'Cite question' })).toBeVisible();
  root.unmount(); expect(listeners.size).toBe(0);
});
