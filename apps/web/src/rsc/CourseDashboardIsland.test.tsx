import type { ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { Course } from '@videoq/trpc';
import CourseDashboardIsland from './CourseDashboardIsland';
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
const read = vi.fn(), analytics = vi.fn();
const data = { summary: { total_questions: 24, date_range: { first: '2026-11-01', last: '2026-11-30' } }, time_series: [{ date: '2026-11-01', count: 24 }], feedback: { good: 12, bad: 2, none: 10 } };
const props: CourseDialogIslandProps = { subject: 'member', courseId: 42, locale: 'en', open: true, admitted: true, loading: <p role="status">Loading dashboard</p>, failure: <p role="alert">Dashboard unavailable</p>, onClose: vi.fn(), onSaved: vi.fn() };
beforeEach(() => {
  session.isPending = false; session.data = { user: { id: 'member' } }; language.value = 'en'; listeners.clear(); clients.mockReset();
  read.mockReset().mockResolvedValue(course); analytics.mockReset().mockResolvedValue(data);
  globalThis.__setMockLanguage('en'); globalThis.__setTrpcHandler('courses.get', read); globalThis.__setTrpcHandler('chat.analytics', analytics);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('loads the existing dashboard with both charts using the protected course analytics', async () => {
  render(<CourseDashboardIsland {...props} />);
  await screen.findByRole('heading', { name: 'dashboard.timeSeries.title' });
  expect(screen.getByRole('heading', { name: 'dashboard.feedback.title' })).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'dashboard.title' })).toBeInTheDocument(); expect(analytics).toHaveBeenCalledExactlyOnceWith({ courseId: 42 });
});
it('does not fetch when closed, paused or the expected identity is missing', () => {
  const root = render(<CourseDashboardIsland {...props} open={false} />); root.rerender(<CourseDashboardIsland {...props} admitted={false} />);
  session.data = { user: { id: 'other' } }; root.rerender(<CourseDashboardIsland {...props} />);
  expect(read).not.toHaveBeenCalled(); expect(analytics).not.toHaveBeenCalled();
});
it.each([{ ...course, access_role: 'member' as const }, { ...course, id: 43 }])('rejects non-owner or mismatched course %#', async result => {
  read.mockResolvedValueOnce(result); render(<CourseDashboardIsland {...props} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Dashboard unavailable'); expect(analytics).not.toHaveBeenCalled();
});
it('hides and pauses the original dialog during admission and reuses the same cached analytics on return', async () => {
  const root = render(<CourseDashboardIsland {...props} />); await screen.findByRole('heading', { name: 'dashboard.timeSeries.title' });
  const dialog = screen.getByRole('dialog'); root.rerender(<CourseDashboardIsland {...props} admitted={false} />); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  root.rerender(<CourseDashboardIsland {...props} />); await screen.findByRole('dialog'); expect(screen.getByRole('dialog')).toBe(dialog); expect(analytics).toHaveBeenCalledTimes(1);
});
it('requests a root check when the expected identity changes', () => {
  const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
  try { session.data = null; render(<CourseDashboardIsland {...props} />); expect(check).toHaveBeenCalledTimes(1); expect(read).not.toHaveBeenCalled(); }
  finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
});
it('waits for the requested locale and releases its subscription', async () => {
  const root = render(<CourseDashboardIsland {...props} locale="ja" />); expect(read).not.toHaveBeenCalled();
  act(() => { language.value = 'ja'; for (const changed of listeners) changed(); }); await screen.findByRole('dialog'); root.unmount(); expect(listeners.size).toBe(0);
});
it('sanitizes an initial permission lookup outage', async () => {
  read.mockRejectedValueOnce(new Error('Private diagnostics')); render(<CourseDashboardIsland {...props} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Dashboard unavailable'); expect(screen.queryByText('Private diagnostics')).not.toBeInTheDocument(); expect(analytics).not.toHaveBeenCalled();
});
