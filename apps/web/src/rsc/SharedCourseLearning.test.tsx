import { StrictMode, useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import { ServerSharedCourseLearning, ServerSharedCourseLearningContent } from './ServerSharedCourseLearning';
import { SharedCourseBoundary } from './SharedCourseBoundary';
import { shouldRevalidate } from './shared-course-access-route';
import { useSharedInteractionAdmission } from './shared-interaction-admission';
import { SharedQaPresentation } from './SharedQaPresentation';
import type { SharedCourseQaIslandProps } from './SharedCourseQaIsland';
import type { TFunction } from 'i18next';
const { session, selection, received, lifetimes } = vi.hoisted(() => ({ session: { isPending: false, data: null as { user: { id: string } } | null, error: null, refetch: vi.fn() },
  lifetimes: { next: 0, active: new Set<number>() },
  selection: { enabled: true, selectedId: 7, title: 'Lecture', playFromTime: vi.fn() }, received: vi.fn() }));
vi.unmock('react-router');
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('./PreparedCourseSelection', () => ({ useCourseSelection: () => selection, CourseOverviewSlot: () => <p>Prepared overview</p> }));
vi.mock('./CourseViewer', () => ({ useCourseViewer: () => ({ revealPlayer: vi.fn(), onComposerFocus: vi.fn() }) }));
vi.mock('./SharedCourseQaIsland', () => ({ default: function MockQa(props: SharedCourseQaIslandProps) { received(props); const admitted = useSharedInteractionAdmission(props); const [draft, setDraft] = useState('');
  const [instance] = useState(() => ++lifetimes.next);
  useEffect(() => { lifetimes.active.add(instance); return () => { lifetimes.active.delete(instance); }; }, [instance]);
  return <SharedQaPresentation enabled={admitted}><input aria-label="QA draft" disabled={!admitted || !props.active} value={draft} onChange={e => setDraft(e.target.value)} /></SharedQaPresentation>;
} }));
const t = ((key: string) => key) as TFunction;
function setup(responsive = false) {
  const state = { slug: 'sample', courseId: 42, locale: 'en' as const }, snapshot = () => ({ ...state, snapshot: crypto.randomUUID() });
  const resource = vi.fn(({ request }: { request: Request }) => { const url = new URL(request.url); return data({ access: { ok: true, view: url.searchParams.get('_view'), request: url.searchParams.get('_request'), ...state, subject: session.data?.user.id ?? null, expiresAt: session.data ? '2099-01-01T00:00:00Z' : null } }); });
  function Frame() { const current = useLoaderData<ReturnType<typeof snapshot>>(); const [desktop, setDesktop] = useState(false); return <SharedCourseBoundary {...current} checking={<p>Checking</p>} failure={<p>Failed</p>} retry={<button>Retry</button>}>
    <ServerSharedCourseLearning {...current} action="/share/sample/_access" t={t}>{responsive ? <><button onClick={() => setDesktop(value => !value)}>Resize</button>{desktop ? <section key="desktop"><ServerSharedCourseLearningContent /></section> : <aside key="mobile"><ServerSharedCourseLearningContent /></aside>}</> : undefined}</ServerSharedCourseLearning>
  </SharedCourseBoundary>; }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: snapshot, element: <Frame /> }, { path: '/share/:slug/_access', loader: resource, shouldRevalidate }], { hydrationData: { loaderData: { main: snapshot() } } });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>); return { router, resource, state };
}
beforeEach(() => { received.mockReset(); session.isPending = false; session.data = null; selection.enabled = true; selection.selectedId = 7; selection.title = 'Lecture';
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it('loads QA only on first activation and retains draft across overview and selection updates', async () => {
  const app = setup(); expect(app.resource).not.toHaveBeenCalled(); expect(received).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' })); const input = await screen.findByLabelText('QA draft');
  expect(input).toBeEnabled(); expect(app.resource).toHaveBeenCalledTimes(1); expect(received.mock.lastCall![0]).toMatchObject({ slug: 'sample', courseId: 42, videoId: 7, videoTitle: 'Lecture' });
  fireEvent.change(input, { target: { value: 'Kept QA draft' } }); fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.overview' }));
  expect(input).not.toBeVisible(); expect(input).toBeDisabled();
  selection.selectedId = 8; selection.title = 'Next lecture'; await act(async () => { await app.router.revalidate(); });
  // Re-authorization removes presentation DOM, while the admitted scope's controller retains state.
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' })); expect(screen.getByLabelText('QA draft')).toHaveValue('Kept QA draft'); expect(screen.getByLabelText('QA draft')).toBeEnabled();
  expect(received.mock.lastCall![0]).toMatchObject({ videoId: 8, videoTitle: 'Next lecture', active: true });
});
it('retains one controller across presentation removal and replacement without another access request', async () => {
  const app = setup(true);
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  const mobile = await screen.findByLabelText('QA draft');
  expect(lifetimes.active.size).toBe(1); const controller = [...lifetimes.active];
  fireEvent.change(mobile, { target: { value: 'Responsive draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Resize' }));
  const desktop = screen.getByLabelText('QA draft');
  expect(desktop).not.toBe(mobile); expect(mobile.isConnected).toBe(false);
  expect(desktop).toHaveValue('Responsive draft'); expect(desktop).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Resize' }));
  expect(screen.getAllByLabelText('QA draft')).toHaveLength(1);
  expect(screen.getByLabelText('QA draft')).toHaveValue('Responsive draft');
  expect(app.resource).toHaveBeenCalledTimes(1);
  expect([...lifetimes.active]).toEqual(controller);
});
it('blocks first QA activation while the selection is not admitted', () => {
  selection.enabled = false; const app = setup(); fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  expect(app.resource).not.toHaveBeenCalled(); expect(received).not.toHaveBeenCalled();
});
it('keeps pending identity empty and discards the old draft before admitting anonymous again', async () => {
  const app = setup(true); fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  fireEvent.change(await screen.findByLabelText('QA draft'), { target: { value: 'Anonymous private draft' } });
  session.isPending = true; await act(async () => { await app.router.revalidate(); });
  expect(screen.queryByLabelText('QA draft')).not.toBeInTheDocument(); expect(app.resource).toHaveBeenCalledTimes(1);
  session.isPending = false; await act(async () => { await app.router.revalidate(); });
  expect(await screen.findByLabelText('QA draft')).toHaveValue('');
});
it('discards output and controller state across owner A-B-A and shared scope changes', async () => {
  session.data = { user: { id: 'A' } }; const app = setup(true);
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  fireEvent.change(await screen.findByLabelText('QA draft'), { target: { value: 'A draft' } });
  session.data = { user: { id: 'B' } }; await act(async () => { await app.router.revalidate(); });
  expect(await screen.findByLabelText('QA draft')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('QA draft'), { target: { value: 'B draft' } });
  session.data = { user: { id: 'A' } }; await act(async () => { await app.router.revalidate(); });
  expect(await screen.findByLabelText('QA draft')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('QA draft'), { target: { value: 'Discard on slug change' } });
  app.state.slug = 'another'; await act(async () => { await app.router.revalidate(); });
  expect(screen.queryByLabelText('QA draft')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  expect(await screen.findByLabelText('QA draft')).toHaveValue('');
});
