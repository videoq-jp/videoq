import { StrictMode, useLayoutEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { TFunction } from 'i18next';
import { ServerCourseExit, ServerCourseDeleteMenuItem, ServerCourseLeaveButton, ServerCourseExitError } from './ServerCourseExit';
import { ServerCourseFeedback } from './ServerCourseFeedback';
import { SessionAdmission } from './session-admission';
import { useCourseOperations } from './CourseOperations';
const { load, exit, navigation } = vi.hoisted(() => ({ load: vi.fn(), exit: vi.fn(), navigation: { fail: false } }));
vi.mock('./course-exit-loader', () => ({ loadCourseExit: load }));
vi.unmock('react-router');
vi.mock('react-router', async importOriginal => {
  const original = await importOriginal<typeof import('react-router')>();
  return { ...original, useNavigate: () => { const navigate = original.useNavigate(); return (...args: Parameters<typeof navigate>) => navigation.fail ? Promise.reject(new Error('Navigation failed')) : navigate(...args); } };
});
const t = ((key: string, args?: { name?: string }) => key === 'confirmations.leaveCourse' ? `Leave ${args?.name}?` : key) as TFunction;
function Probe() {
  const { lock, operation } = useCourseOperations();
  return <><span data-testid="operation">{operation ?? 'idle'}</span><button onClick={() => { const release = lock?.acquire('edit'); release?.(); }}>Try edit</button></>;
}
function setup(canManage = true) {
  const initial = { subject: 'member', courseId: 42, locale: 'en' as 'ja' | 'en', canManage, ready: true };
  let change!: (patch: Partial<typeof initial>) => void;
  function Frame() {
    const [state, setState] = useState(initial); useLayoutEffect(() => { change = patch => setState(current => ({ ...current, ...patch })); }, []);
    return <SessionAdmission value={{ subject: state.subject, ready: state.ready }}><ServerCourseFeedback {...state} t={t}><ServerCourseExit {...state} name="Example course" t={t}>
      <Probe /><ul><ServerCourseDeleteMenuItem t={t} /></ul><ServerCourseLeaveButton t={t} /><ServerCourseExitError t={t} />
    </ServerCourseExit></ServerCourseFeedback></SessionAdmission>;
  }
  const list = vi.fn(() => null), router = createMemoryRouter([{ id: 'main', path: '/', loader: () => null, element: <Frame /> },
    { path: '/en/videos/courses', loader: list, element: <p>Course list</p> }, { path: '/videos/courses', loader: list, element: <p>Course list</p> }], { hydrationData: { loaderData: { main: null } } });
  const root = render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  return { ...root, router, list, change: (patch: Partial<typeof initial>) => act(() => change(patch)) };
}
const deletion = () => screen.getByRole('button', { name: 'videos.courseDetail.delete' });
const leaving = () => screen.getByRole('button', { name: 'videos.courseDetail.leave' });
const acceptDelete = () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'common.actions.delete' }));
beforeEach(() => { load.mockReset().mockResolvedValue({ exitCourse: exit }); exit.mockReset().mockResolvedValue(undefined); navigation.fail = false; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('shows only the permitted original action and does not import a write before confirmation', async () => {
  setup(); expect(screen.queryByRole('button', { name: 'videos.courseDetail.leave' })).not.toBeInTheDocument(); expect(load).not.toHaveBeenCalled();
  fireEvent.click(deletion()); await screen.findByRole('dialog', { name: 'confirmations.deleteCourse' }); expect(load).not.toHaveBeenCalled(); expect(exit).not.toHaveBeenCalled();
  expect(screen.getByTestId('operation')).toHaveTextContent('delete'); fireEvent.click(screen.getByRole('button', { name: 'common.actions.cancel' }));
  await waitFor(() => expect(screen.getByTestId('operation')).toHaveTextContent('idle')); expect(deletion()).not.toBeDisabled();
});
it('deletes once with the original busy control and navigates to the localized course list', async () => {
  const app = setup(); let finish!: () => void; exit.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete();
  await waitFor(() => expect(exit).toHaveBeenCalledExactlyOnceWith(42, 'delete', 'en', expect.any(AbortSignal)));
  expect(deletion()).toBeDisabled(); expect(deletion()).toHaveAttribute('aria-busy', 'true'); expect(deletion().querySelector('svg.lucide-trash')).toBeNull();
  fireEvent.click(deletion()); expect(exit).toHaveBeenCalledTimes(1); await act(async () => { finish(); }); await screen.findByText('Course list');
  expect(app.router.state.location.pathname).toBe('/en/videos/courses'); expect(app.list).toHaveBeenCalledTimes(1);
});
it('retains the member leave wording, description and protected procedure', async () => {
  const app = setup(false); expect(screen.queryByRole('button', { name: 'videos.courseDetail.delete' })).not.toBeInTheDocument(); fireEvent.click(leaving());
  const dialog = await screen.findByRole('dialog', { name: 'Leave Example course?' }); expect(dialog).toHaveTextContent('confirmations.leaveCourseDescription');
  fireEvent.click(within(dialog).getByRole('button', { name: 'videos.courseDetail.leave' })); await screen.findByText('Course list');
  expect(exit).toHaveBeenCalledExactlyOnceWith(42, 'leave', 'en', expect.any(AbortSignal)); expect(app.list).toHaveBeenCalledTimes(1);
});
it('keeps the original inline error and permits an explicitly confirmed retry', async () => {
  const app = setup(); exit.mockRejectedValueOnce(new Error('Delete unavailable'));
  fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete(); expect(await screen.findByRole('alert')).toHaveTextContent('Delete unavailable');
  expect(app.router.state.location.pathname).toBe('/'); fireEvent.click(deletion()); await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.cancel' })); expect(screen.getByRole('alert')).toHaveTextContent('Delete unavailable');
  await waitFor(() => expect(deletion()).not.toBeDisabled()); fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete(); await screen.findByText('Course list'); expect(exit).toHaveBeenCalledTimes(2);
});
it('uses translated failure copy for chunk errors and never attempts a write', async () => {
  load.mockRejectedValueOnce(new Error('module implementation diagnostic')); setup(); fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete();
  expect(await screen.findByRole('alert')).toHaveTextContent('videos.courseDetail.deleteError'); expect(screen.queryByText('module implementation diagnostic')).not.toBeInTheDocument(); expect(exit).not.toHaveBeenCalled();
});
it('retries only list navigation after a saved delete, retaining its lock until navigation succeeds', async () => {
  navigation.fail = true; const app = setup(); fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete();
  expect(await screen.findByRole('alert')).toHaveTextContent('common.messages.connectionFailed'); expect(exit).toHaveBeenCalledTimes(1); expect(deletion()).toBeDisabled();
  expect(screen.getByTestId('operation')).toHaveTextContent('delete'); navigation.fail = false; fireEvent.click(screen.getByRole('button', { name: 'chat.retry' }));
  await screen.findByText('Course list'); expect(exit).toHaveBeenCalledTimes(1); expect(app.list).toHaveBeenCalledTimes(1);
});
it('pauses success navigation during root verification and resumes it once for the same owner', async () => {
  const app = setup(); let finish!: () => void; exit.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete(); await waitFor(() => expect(exit).toHaveBeenCalledTimes(1));
  app.change({ ready: false }); await act(async () => { finish(); }); expect(app.router.state.location.pathname).toBe('/'); expect(app.list).not.toHaveBeenCalled();
  app.change({ ready: true }); await screen.findByText('Course list'); expect(app.list).toHaveBeenCalledTimes(1); expect(exit).toHaveBeenCalledTimes(1);
});
it('cancels a pending confirmation during admission checking', async () => {
  const app = setup(); fireEvent.click(deletion()); await screen.findByRole('dialog'); app.change({ ready: false });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument()); expect(exit).not.toHaveBeenCalled(); expect(load).not.toHaveBeenCalled();
  app.change({ ready: true }); await waitFor(() => expect(deletion()).not.toBeDisabled());
});
it('rechecks admission after a held importer and does not send a stale write', async () => {
  let finish!: (module: { exitCourse: typeof exit }) => void; load.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const app = setup(); fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete(); await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  app.change({ ready: false }); await act(async () => { finish({ exitCourse: exit }); }); expect(exit).not.toHaveBeenCalled();
  app.change({ ready: true }); await waitFor(() => expect(deletion()).not.toBeDisabled());
});
it.each(['subject', 'courseId', 'locale', 'canManage'] as const)('aborts old %s writes and ignores their late completion', async field => {
  const app = setup(); let finish!: () => void; exit.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete(); await waitFor(() => expect(exit).toHaveBeenCalledTimes(1));
  const signal = exit.mock.calls[0][3] as AbortSignal;
  app.change(field === 'subject' ? { subject: 'another' } : field === 'courseId' ? { courseId: 43 } : field === 'locale' ? { locale: 'ja' } : { canManage: false });
  expect(signal.aborted).toBe(true); await act(async () => { finish(); }); expect(app.router.state.location.pathname).toBe('/'); expect(app.list).not.toHaveBeenCalled();
});
it('abandons a role-invalid confirmation and permits the new member action', async () => {
  const app = setup(); fireEvent.click(deletion()); await screen.findByRole('dialog'); app.change({ canManage: false });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument()); expect(load).not.toHaveBeenCalled();
  fireEvent.click(leaving()); await screen.findByRole('dialog', { name: 'Leave Example course?' });
});
it('does not revive account A to B to A success navigation', async () => {
  const app = setup(); let finish!: () => void; exit.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete(); await waitFor(() => expect(exit).toHaveBeenCalledTimes(1));
  app.change({ ready: false }); await act(async () => { finish(); }); app.change({ subject: 'another' }); app.change({ subject: 'member', ready: true });
  expect(app.list).not.toHaveBeenCalled(); expect(app.router.state.location.pathname).toBe('/'); expect(deletion()).not.toBeDisabled();
});
it('drops an obsolete action on unmount without navigation', async () => {
  const app = setup(); let finish!: () => void; exit.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(deletion()); await screen.findByRole('dialog'); acceptDelete(); await waitFor(() => expect(exit).toHaveBeenCalledTimes(1)); app.unmount();
  await act(async () => { finish(); }); expect(app.list).not.toHaveBeenCalled();
});
