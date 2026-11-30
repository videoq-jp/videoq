import { StrictMode, useCallback, useLayoutEffect } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, Outlet, RouterProvider, useLoaderData, useRevalidator } from 'react-router';
import type { TFunction } from 'i18next';
import { SessionBoundary } from './SessionBoundary';
import { ServerCourseExit, ServerCourseDeleteMenuItem, ServerCourseExitError } from './ServerCourseExit';
import { ServerCourseFeedback } from './ServerCourseFeedback';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import type { CourseFeedbackIslandProps } from './course-feedback-contract';
import type { FeedbackContextValue } from '../components/common/feedback';

vi.unmock('react-router');
const { exit, trace } = vi.hoisted(() => ({ exit: vi.fn(), trace: [] as Array<Record<string, unknown>> }));
vi.mock('./course-exit-loader', () => ({ loadCourseExit: async () => ({ exitCourse: exit }) }));
vi.mock('./course-operation-lock', async importOriginal => {
  const actual = await importOriginal<typeof import('./course-operation-lock')>();
  return { courseOperationLock: () => {
    const lock = actual.courseOperationLock();
    return { ...lock,
      start: () => { trace.push({ step: 'lock-start' }); lock.start(); },
      stop: () => { trace.push({ step: 'lock-stop' }); lock.stop(); },
      acquire: (kind: Parameters<typeof lock.acquire>[0]) => {
        const release = lock.acquire(kind); trace.push({ step: 'lock-acquire', accepted: !!release });
        return release ? () => { trace.push({ step: 'lock-release' }); release(); } : null;
      },
    };
  } };
});
// Test-only cold import/registration trace. Preserve the actual island/provider and all assertions.
vi.mock('./course-feedback-loader', async importOriginal => {
  const actual = await importOriginal<typeof import('./course-feedback-loader')>();
  return { loadCourseFeedback: async () => {
    trace.push({ step: 'import-start' });
    const { default: Island } = await actual.loadCourseFeedback();
    const { default: i18n } = await import('../i18n/config');
    trace.push({ step: 'import-resolved', language: i18n.language, initialized: i18n.isInitialized });
    function DiagnosticIsland(props: CourseFeedbackIslandProps) {
      const registerService = props.register;
      const register = useCallback((service: FeedbackContextValue | null) => {
        trace.push({ step: service ? 'register-service' : 'register-null' });
        if (!service) { registerService(null); return; }
        registerService({ ...service, requestConfirmation: async options => {
          trace.push({ step: 'confirmation-request' });
          const result = await service.requestConfirmation(options);
          trace.push({ step: 'confirmation-result', result }); return result;
        } });
      }, [registerService]);
      useLayoutEffect(() => {
        const changed = (language: string) => { trace.push({ step: 'language-changed', language, initialized: i18n.isInitialized }); };
        i18n.on('languageChanged', changed);
        trace.push({ step: 'island-layout-setup', language: i18n.language, initialized: i18n.isInitialized });
        return () => { trace.push({ step: 'island-layout-cleanup' }); i18n.off('languageChanged', changed); };
      }, []);
      return <Island {...props} register={register} />;
    }
    return { default: DiagnosticIsland };
  } };
});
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
  const button = await screen.findByRole('button', { name: 'videos.courseDetail.delete' });
  trace.push({ step: 'delete-click', disabled: button.hasAttribute('disabled') }); fireEvent.click(button);
  let dialog: HTMLElement;
  try { dialog = await screen.findByRole('dialog'); } catch (error) { console.info('Course exit confirmation diagnostic', JSON.stringify(trace)); throw error; }
  trace.push({ step: 'dialog-found' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'common.actions.delete' }));
  await waitFor(() => expect(exit).toHaveBeenCalledTimes(1));
}
beforeEach(() => {
  exit.mockReset(); trace.length = 0; localStorage.clear();
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { console.info('Course exit confirmation trace', JSON.stringify(trace)); vi.restoreAllMocks(); });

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
