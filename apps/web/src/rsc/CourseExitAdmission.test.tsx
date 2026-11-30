import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, Outlet, RouterProvider, useLoaderData, useRevalidator } from 'react-router';
import type { TFunction } from 'i18next';
import { SessionBoundary } from './SessionBoundary';
import { ServerCourseExit, ServerCourseDeleteMenuItem, ServerCourseExitError } from './ServerCourseExit';
import { ServerCourseFeedback } from './ServerCourseFeedback';
import { SESSION_CHECK_EVENT } from '../lib/session-events';

vi.unmock('react-router');
const { exit } = vi.hoisted(() => ({ exit: vi.fn() }));
vi.mock('./course-exit-loader', () => ({ loadCourseExit: async () => ({ exitCourse: exit }) }));
const t = ((key: string) => key) as TFunction;
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
const labels = { subject: 'member', expiresAt: '2099-01-01T00:00:00Z', login: '/en/login', checkingLabel: 'Checking identity', failureLabel: 'Identity unavailable', retryLabel: 'Retry identity' };
function Root() {
  const data = useLoaderData<typeof labels & { snapshot: string }>();
  const { revalidate } = useRevalidator();
  return <SessionBoundary {...data} refresh={revalidate}><Outlet /></SessionBoundary>;
}
function Course() {
  return <ServerCourseFeedback subject="member" courseId={42} locale="en" t={t}>
    <ServerCourseExit subject="member" courseId={42} locale="en" canManage name="Synthetic course" t={t}>
      <ul><ServerCourseDeleteMenuItem t={t} /></ul><ServerCourseExitError t={t} />
    </ServerCourseExit>
  </ServerCourseFeedback>;
}
function setup() {
  const state = { deleted: false, rootReads: 0, courseReads: 0, listReads: 0, rootGate: null as ReturnType<typeof deferred> | null };
  const router = createMemoryRouter([{ id: 'root', element: <Root />, loader: async () => {
    const snapshot = String(++state.rootReads);
    await state.rootGate?.promise;
    return { ...labels, snapshot };
  }, children: [
    { path: '/en/videos/courses/42', element: <Course />, loader: () => {
      state.courseReads++;
      if (state.deleted) throw new Response(null, { status: 404 });
      return null;
    }, errorElement: <><p role="alert">Course not found</p><Link to="/en/videos/courses">Back to list</Link></> },
    { path: '/en/videos/courses', loader: () => { state.listReads++; return null; }, element: <h1>Course list</h1> },
  ] }], { initialEntries: ['/en/videos/courses/42'] });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  return { state, router };
}
async function confirmDeletion() {
  fireEvent.click(await screen.findByRole('button', { name: 'videos.courseDetail.delete' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'common.actions.delete' }));
  await waitFor(() => expect(exit).toHaveBeenCalledTimes(1));
}
beforeEach(() => {
  exit.mockReset(); localStorage.clear();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { vi.restoreAllMocks(); });

it('reveals a fresh 404 when revalidation observes a committed delete before its response completes', async () => {
  const write = deferred(); exit.mockReturnValue(write.promise);
  const { state, router } = setup(); await confirmDeletion();
  const signal = exit.mock.calls[0][3] as AbortSignal;
  state.deleted = true; state.rootGate = deferred();
  fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await waitFor(() => expect(state.courseReads).toBe(2));
  expect(screen.getByRole('status')).toHaveTextContent('Checking identity');
  expect(screen.getByText('videos.courseDetail.delete')).not.toBeVisible();
  await act(async () => { state.rootGate!.resolve(); });
  expect(await screen.findByRole('alert')).toHaveTextContent('Course not found');
  expect(screen.getByRole('link', { name: 'Back to list' })).toBeVisible();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(signal.aborted).toBe(true);
  await act(async () => { write.resolve(); });
  expect(exit).toHaveBeenCalledTimes(1); expect(state.listReads).toBe(0);
  expect(router.state.location.pathname).toBe('/en/videos/courses/42');
  fireEvent.click(screen.getByRole('link', { name: 'Back to list' }));
  expect(await screen.findByRole('heading', { name: 'Course list' })).toBeVisible();
  expect(state.listReads).toBe(1); expect(exit).toHaveBeenCalledTimes(1);
});

it('defers successful navigation until a held fresh session snapshot commits, then navigates once', async () => {
  const write = deferred(); exit.mockReturnValue(write.promise);
  const { state, router } = setup(); await confirmDeletion();
  state.rootGate = deferred();
  fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await waitFor(() => expect(state.courseReads).toBe(2));
  state.deleted = true;
  await act(async () => { write.resolve(); });
  expect(screen.getByRole('status')).toHaveTextContent('Checking identity');
  expect(router.state.location.pathname).toBe('/en/videos/courses/42');
  expect(state.listReads).toBe(0);
  await act(async () => { state.rootGate!.resolve(); });
  expect(await screen.findByRole('heading', { name: 'Course list' })).toBeVisible();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(state.listReads).toBe(1); expect(exit).toHaveBeenCalledTimes(1);
  expect(router.state.location.pathname).toBe('/en/videos/courses');
});
