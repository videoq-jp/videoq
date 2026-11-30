import { StrictMode, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import { ServerSharedCourseLearning } from './ServerSharedCourseLearning';
import { SharedCourseBoundary } from './SharedCourseBoundary';
import { shouldRevalidate } from './shared-course-access-route';
import { useSharedInteractionAdmission } from './shared-interaction-admission';
import type { SharedCourseQaIslandProps } from './SharedCourseQaIsland';
import type { TFunction } from 'i18next';
const { session, selection, received } = vi.hoisted(() => ({ session: { isPending: false, data: null, error: null, refetch: vi.fn() },
  selection: { enabled: true, selectedId: 7, title: 'Lecture', playFromTime: vi.fn() }, received: vi.fn() }));
vi.unmock('react-router');
vi.mock('../lib/authSession', () => ({ useAuthSession: () => session }));
vi.mock('./PreparedCourseSelection', () => ({ useCourseSelection: () => selection, CourseOverviewSlot: () => <p>Prepared overview</p> }));
vi.mock('./CourseViewer', () => ({ useCourseViewer: () => ({ revealPlayer: vi.fn(), onComposerFocus: vi.fn() }) }));
vi.mock('./SharedCourseQaIsland', () => ({ default: function MockQa(props: SharedCourseQaIslandProps) { received(props); const admitted = useSharedInteractionAdmission(props); const [draft, setDraft] = useState('');
  return <input aria-label="QA draft" disabled={!admitted || !props.active} value={draft} onChange={e => setDraft(e.target.value)} />;
} }));
const t = ((key: string) => key) as TFunction;
function setup() {
  const state = { slug: 'sample', courseId: 42, locale: 'en' as const }, snapshot = () => ({ ...state, snapshot: crypto.randomUUID() });
  const resource = vi.fn(({ request }: { request: Request }) => { const url = new URL(request.url); return data({ access: { ok: true, view: url.searchParams.get('_view'), request: url.searchParams.get('_request'), ...state, subject: null, expiresAt: null } }); });
  function Frame() { const current = useLoaderData<ReturnType<typeof snapshot>>(); return <SharedCourseBoundary {...current} checking={<p>Checking</p>} failure={<p>Failed</p>} retry={<button>Retry</button>}>
    <ServerSharedCourseLearning {...current} action="/share/sample/_access" t={t} />
  </SharedCourseBoundary>; }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: snapshot, element: <Frame /> }, { path: '/share/:slug/_access', loader: resource, shouldRevalidate }], { hydrationData: { loaderData: { main: snapshot() } } });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>); return { router, resource, state };
}
beforeEach(() => { received.mockReset(); selection.enabled = true; selection.selectedId = 7; selection.title = 'Lecture';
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
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' })); expect(screen.getByLabelText('QA draft')).toBe(input); expect(input).toHaveValue('Kept QA draft');
  expect(received.mock.lastCall![0]).toMatchObject({ videoId: 8, videoTitle: 'Next lecture', active: true });
});
it('blocks first QA activation while the selection is not admitted', () => {
  selection.enabled = false; const app = setup(); fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  expect(app.resource).not.toHaveBeenCalled(); expect(received).not.toHaveBeenCalled();
});
