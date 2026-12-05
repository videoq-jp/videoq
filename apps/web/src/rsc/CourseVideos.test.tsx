import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router';
import type { TFunction } from 'i18next';
import type { VideoInCourse } from '../lib/api';
import { ServerCourseHeader } from './ServerCourseHeader';
import { ServerCourseManagement } from './ServerCourseManagement';
import { ServerCourseDashboardMenuItem } from './ServerCourseDashboard';
import { ServerCourseParticipantsMenuItem } from './ServerCourseParticipants';
import { ServerCourseShareMenuItem } from './ServerCourseShare';
import { ServerCourseDeleteMenuItem, ServerCourseLeaveButton, ServerCourseExitError } from './ServerCourseExit';
import { ServerCourseEditMenuItem } from './ServerCourseEditor';
import { ServerCourseVideos } from './ServerCourseVideos';
import { CourseSelection, CourseMediaSlot, useCourseSelection } from './CourseSelection';
import { CourseViewer, useCourseViewer } from './CourseViewer';
import { SessionAdmission } from './session-admission';
const { save, loadMutation, loadDrag, deleteCourse, loadExit } = vi.hoisted(() => ({ save: vi.fn(), loadMutation: vi.fn(), loadDrag: vi.fn(), deleteCourse: vi.fn(), loadExit: vi.fn() }));
vi.mock('./course-exit-loader', () => ({ loadCourseExit: loadExit }));
vi.mock('./course-video-mutation-loader', () => ({ loadCourseVideoMutation: loadMutation }));
vi.mock('./course-drag-loader', () => ({ loadCourseDragEngine: loadDrag }));
vi.unmock('react-router');
const t = ((key: string, args?: { count?: number }) => key === 'videos.courseDetail.videoCount' ? `${args?.count} lectures` : key) as TFunction;
function prepared(id: number | null) {
  return { kind: id === null ? 'placeholder' as const : 'file' as const, playback: id === null ? null : { id, source_type: 'uploaded' as const },
    media: id === null ? <p>Empty player</p> : <video data-testid={`media-${id}`} controls src={`/media-${id}.mp4`} />, heading: null, overview: null };
}
function Controls() {
  const viewer = useCourseViewer(), selection = useCourseSelection();
  return <><button onClick={() => viewer.setPanelTab('videos')}>Open videos</button><button onClick={() => viewer.setPanelTab('assistant')}>Open assistant</button><span data-testid="selected">{selection.selectedId}</span></>;
}
function setup(ids = [1, 2], canManage = true, actions = false) {
  const frame = { ids, canManage, subject: 'member', ready: true, name: 'Course', locale: 'en' as 'en' | 'ja', revision: 1 };
  const snapshot = () => ({ ...frame, ids: [...frame.ids] });
  const main = vi.fn(snapshot), resource = vi.fn(({ request }: { request: Request }) => {
    const url = new URL(request.url), videoId = Number(url.searchParams.get('_video'));
    return { selection: { ok: true, view: url.searchParams.get('_view'), request: url.searchParams.get('_request'), courseId: 42, videoId, subject: frame.subject, ...prepared(videoId) } };
  });
  function Frame() {
    const state = useLoaderData<typeof frame>();
    const videos = state.ids.map((id, order) => ({ id, title: `Video ${id}`, order, status: 'completed', source_type: 'uploaded', tags: [] }) as unknown as VideoInCourse);
    return <SessionAdmission value={{ subject: state.subject, ready: state.ready }}><CourseSelection subject={state.subject} courseId={42} action="/selection" snapshot={`revision-${state.revision}`} initial={prepared(state.ids[0] ?? null)}
      videos={videos.map(({ id, title }) => ({ id, title }))} loading={<p>Loading video</p>} failure={<p>Media failed</p>} retry={<button>Retry media</button>}>
      <CourseViewer><ServerCourseManagement subject={state.subject} courseId={42} locale={state.locale} canManage={state.canManage} name={state.name} t={t}>{!actions && <h1>{state.name}</h1>}{actions ? <ServerCourseHeader name={state.name} locale={state.locale} canManage={state.canManage} t={t} /> : state.canManage && <ul><ServerCourseShareMenuItem t={t} /><ServerCourseParticipantsMenuItem t={t} /><ServerCourseDashboardMenuItem t={t} /><ServerCourseEditMenuItem t={t} /><ServerCourseDeleteMenuItem t={t} /></ul>}{!actions && <ServerCourseLeaveButton t={t} />}<ServerCourseExitError t={t} /><Controls /><CourseMediaSlot /><ServerCourseVideos subject={state.subject} courseId={42} locale={state.locale} videos={videos} canManage={state.canManage} t={t} /></ServerCourseManagement></CourseViewer>
    </CourseSelection></SessionAdmission>;
  }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: main, element: <Frame /> }, { path: '/selection', loader: resource }, { path: '/en/videos/courses', element: <p>Course list after exit</p> }, { path: '/videos/courses', element: <p>Course list after exit</p> }], { hydrationData: { loaderData: { main: snapshot() } } });
  const root = render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  fireEvent.click(screen.getByText('Open videos'));
  return { ...root, frame, main, resource, router, refresh: async () => { frame.revision++; await act(async () => { await router.revalidate(); }); } };
}
const row = (id: number) => screen.getByTitle(`Video ${id}`).closest('.group')!;
const remove = (id: number) => within(row(id) as HTMLElement).getByRole('button', { name: 'videos.courseDetail.removeFromCourse' });
const drag = (id: number) => screen.getByLabelText(`videos.courses.dragHandle: Video ${id}`);
const confirm = () => screen.getByRole('button', { name: 'common.actions.confirm' });
beforeEach(() => {
  deleteCourse.mockReset().mockResolvedValue(undefined); loadExit.mockReset().mockResolvedValue({ exitCourse: deleteCourse });
  save.mockReset().mockResolvedValue(undefined); loadMutation.mockReset().mockResolvedValue({ saveCourseVideos: save }); loadDrag.mockReset().mockImplementation(() => import('./CourseDragEngine'));
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}); vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('shows the original row, status and selected styling without fetching drag or mutation modules', () => {
  setup(); expect(row(1)).toHaveClass('border-l-4', 'border-key-900', 'bg-blue-50');
  expect(screen.getByTitle('Video 1')).toHaveAttribute('aria-pressed', 'true');
  expect(within(row(1) as HTMLElement).getByText('common.status.completed')).toHaveClass('mt-1', 'ml-0');
  expect(drag(1)).toHaveAttribute('aria-disabled', 'false'); expect(loadMutation).not.toHaveBeenCalled(); expect(loadDrag).not.toHaveBeenCalled();
});
it('selects through the original title or row and keeps media selection independent of membership', async () => {
  const app = setup(); fireEvent.click(screen.getByTitle('Video 2')); await screen.findByTestId('media-2');
  expect(screen.getByTitle('Video 2')).toHaveAttribute('aria-pressed', 'true'); expect(app.resource).toHaveBeenCalledTimes(1);
  fireEvent.click(row(1)); await screen.findByTestId('media-1'); expect(screen.getByTitle('Video 1')).toHaveAttribute('aria-pressed', 'true'); expect(loadMutation).not.toHaveBeenCalled();
});
it('does not select a row or import mutation code before the original removal confirmation', async () => {
  setup(); fireEvent.pointerDown(remove(2)); fireEvent.mouseDown(remove(2)); fireEvent.click(remove(2));
  await screen.findByRole('dialog', { name: 'videos.courseDetail.removeVideoConfirm' });
  expect(screen.getByTestId('selected')).toHaveTextContent('1'); expect(loadMutation).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.cancel' })); expect(save).not.toHaveBeenCalled();
});
it('saves confirmed removal once, keeps a newer selection and revalidates rows', async () => {
  const app = setup(); let finish!: () => void; save.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(remove(1)); await screen.findByRole('dialog'); fireEvent.click(confirm());
  await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith(42, { kind: 'remove', videoId: 1 }, 'en', expect.any(AbortSignal)));
  expect(remove(1)).toBeDisabled(); expect(screen.getByRole('button', { name: 'videos.courseDetail.editTitle' })).toBeDisabled(); expect(screen.getByLabelText('videos.courseDetail.pickFromLibrary')).toBeDisabled(); expect(remove(1)).toHaveAttribute('aria-busy', 'true'); expect(remove(2)).toBeDisabled();
  fireEvent.click(remove(2).parentElement!); expect(screen.getByTestId('selected')).toHaveTextContent('1');
  fireEvent.click(screen.getByTitle('Video 2')); await screen.findByTestId('media-2');
  app.frame.ids = [2]; await act(async () => { finish(); });
  await waitFor(() => expect(screen.queryByTitle('Video 1')).not.toBeInTheDocument());
  expect(screen.getByTestId('selected')).toHaveTextContent('2'); expect(app.main).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
});
it('shows the original error toast after a failed write without clearing the selected video', async () => {
  setup(); save.mockRejectedValueOnce(new Error('Unavailable'));
  fireEvent.click(remove(1)); await screen.findByRole('dialog'); fireEvent.click(confirm());
  expect(await screen.findByRole('alert')).toHaveTextContent('videos.courseDetail.removeVideoError');
  expect(screen.getByTestId('media-1')).toBeInTheDocument(); expect(screen.getByTitle('Video 1')).toHaveAttribute('aria-pressed', 'true');
});
it('keeps one-video drag handles visible and lets members select without management controls', async () => {
  const app = setup([1]); expect(drag(1)).toBeVisible(); app.frame.canManage = false; await app.refresh();
  expect(screen.queryByLabelText('videos.courses.dragHandle: Video 1')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('videos.courseDetail.removeFromCourse')).not.toBeInTheDocument();
  expect(screen.getByTitle('Video 1')).toHaveAttribute('aria-pressed', 'true');
});
it('hides dragging on mobile while keeping confirmed removal available', async () => {
  const app = setup(); act(() => { Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 }); window.dispatchEvent(new Event('resize')); });
  expect(screen.queryByLabelText('videos.courses.dragHandle: Video 1')).not.toBeInTheDocument();
  fireEvent.click(remove(2)); await screen.findByRole('dialog'); app.frame.ids = [1]; fireEvent.click(confirm());
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1)); await waitFor(() => expect(screen.queryByTitle('Video 2')).not.toBeInTheDocument());
});
it('cancels confirmation during an admission check without issuing a write', async () => {
  const app = setup(); fireEvent.click(remove(2)); await screen.findByRole('dialog'); app.frame.ready = false; await app.refresh();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); expect(save).not.toHaveBeenCalled(); expect(remove(2)).toBeDisabled();
});
it('uses the actual deferred keyboard sensors on div rows and saves their order', async () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const parentRow = this.closest('.group'), list = parentRow?.parentElement;
    const index = parentRow && list ? Array.from(list.children).indexOf(parentRow) : 0, top = Math.max(index, 0) * 60;
    return { x: 0, y: top, top, left: 0, right: 600, bottom: top + 60, width: 600, height: 60, toJSON: () => ({}) };
  });
  const app = setup(); const handle = drag(1), original = row(1); handle.focus(); fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
  await waitFor(() => expect(handle).toHaveAttribute('aria-pressed', 'true'));
  expect(row(1)).toBe(original); expect(drag(1)).toBe(handle);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  fireEvent.keyDown(document, { key: 'ArrowDown', code: 'ArrowDown' });
  await waitFor(() => expect((row(1) as HTMLElement).style.transform).not.toBe(''));
  app.frame.ids = [2, 1]; fireEvent.keyDown(document, { key: ' ', code: 'Space' });
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0]).toEqual([42, { kind: 'reorder', videoIds: [2, 1] }, 'en', expect.any(AbortSignal)]);
  await waitFor(() => expect(app.main).toHaveBeenCalledTimes(1)); expect(screen.getByTestId('selected')).toHaveTextContent('1');
});
it('renders the original empty and member states', () => {
  setup([], false); expect(screen.getByText('videos.courseDetail.videoListEmpty')).toBeVisible();
  expect(screen.queryByText('videos.courseDetail.videoListEmptyHint')).not.toBeInTheDocument(); expect(screen.getByText('0 lectures')).toBeVisible();
});

it('discards a late drag module after switching panels and clears loading on return', async () => {
  const engine = await import('./CourseDragEngine');
  let finish!: (module: typeof engine) => void;
  loadDrag.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const app = setup(); const handle = drag(1); handle.focus();
  await waitFor(() => expect(loadDrag).toHaveBeenCalledTimes(1));
  expect(handle).toHaveAttribute('aria-busy', 'true');
  fireEvent.click(screen.getByText('Open assistant')); expect(handle).toHaveAttribute('aria-disabled', 'true');
  fireEvent.keyDown(handle, { key: ' ', code: 'Space' }); expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Open videos')); expect(handle).toHaveAttribute('aria-busy', 'false');
  await act(async () => { finish(engine); });
  expect(handle).not.toHaveAttribute('aria-pressed', 'true'); expect(save).not.toHaveBeenCalled();
  fireEvent.focus(handle); await waitFor(() => expect(loadDrag).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(handle).toHaveAttribute('aria-busy', 'false'));
  expect(row(1)).toHaveClass('bg-blue-50'); expect(app.main).not.toHaveBeenCalled();
});

it('opens the original library picker from the prepared header and updates Server rows after adding', async () => {
  globalThis.__setMockAuthSession({ user: { id: 'member', name: 'Member', email: 'member@example.test' } });
  const app = setup();
  const video = (id: number) => ({ id, title: `Video ${id}`, description: `Description ${id}`, file: null, uploaded_at: '2026-09-23T00:00:00Z', status: 'completed', source_type: 'uploaded', tags: [] });
  const read = vi.fn(() => ({ id: 42, name: 'Course', description: '', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: app.frame.ids.length, videos: app.frame.ids.map(id => ({ ...video(id), order: id })), access_role: 'owner' }));
  const list = vi.fn(() => ({ data: [video(1), video(2), video(3)], meta: { total: 3, limit: 24, offset: 0 } }));
  const add = vi.fn(() => { app.frame.ids = [1, 2, 3]; return { message: 'Added', added_count: 1, skipped_count: 0 }; });
  globalThis.__setTrpcHandler('courses.get', read); globalThis.__setTrpcHandler('videos.list', list); globalThis.__setTrpcHandler('memberships.addVideos', add);
  globalThis.__setTrpcHandler('tags.list', () => ({ data: [], meta: { total: 0, limit: 100, offset: 0 } }));
  expect(read).not.toHaveBeenCalled(); expect(list).not.toHaveBeenCalled();
  const trigger = screen.getByLabelText('videos.courseDetail.pickFromLibrary'); trigger.focus(); fireEvent.click(trigger);
  // The original picker is dynamically imported; a cold module load can exceed 1s under the full suite.
  const choice = await screen.findByRole('checkbox', { name: 'Video 3 Description 3' }, { timeout: 5000 });
  expect(drag(1)).toHaveAttribute('aria-disabled', 'true'); expect(remove(1)).toBeDisabled(); expect(screen.getByRole('button', { name: 'videos.courseDetail.editTitle' })).toBeDisabled();
  fireEvent.click(choice); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.add' }));
  await waitFor(() => expect(add).toHaveBeenCalledExactlyOnceWith({ courseId: 42, videoIds: [3] }));
  await screen.findByTitle('Video 3'); await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByTestId('selected')).toHaveTextContent('1'); expect(app.main).toHaveBeenCalledTimes(1);
  expect(trigger).toHaveFocus(); expect(loadMutation).not.toHaveBeenCalled();
});

it('serializes original edit, library and row operations and refreshes the prepared title after editing', async () => {
  globalThis.__setMockAuthSession({ user: { id: 'member', name: 'Member', email: 'member@example.test' } });
  const app = setup();
  const metadata = () => ({ id: 42, name: app.frame.name, description: 'Description', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 2, videos: [], access_role: 'owner' });
  const read = vi.fn(metadata), update = vi.fn((patch: { id: number; name?: string }) => { app.frame.name = patch.name!; return metadata(); });
  globalThis.__setTrpcHandler('courses.get', read); globalThis.__setTrpcHandler('courses.update', update);
  const trigger = screen.getByRole('button', { name: 'videos.courseDetail.editTitle' }); expect(read).not.toHaveBeenCalled(); trigger.focus(); fireEvent.click(trigger);
  const input = await screen.findByLabelText('videos.courses.nameLabel');
  expect(remove(1)).toBeDisabled(); expect(screen.getByRole('button', { name: 'videos.courseDetail.delete' })).toBeDisabled(); expect(drag(1)).toHaveAttribute('aria-disabled', 'true'); expect(screen.getByLabelText('videos.courseDetail.pickFromLibrary')).toBeDisabled();
  fireEvent.change(input, { target: { value: 'Updated course' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  await screen.findByRole('heading', { name: 'Updated course' }); await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(update).toHaveBeenCalledExactlyOnceWith({ id: 42, name: 'Updated course' }); expect(app.main).toHaveBeenCalledTimes(1); expect(trigger).toHaveFocus();
  expect(remove(1)).not.toBeDisabled(); expect(screen.getByTestId('selected')).toHaveTextContent('1');
});

it('shares the delete lock with edit, library and rows, then exits through the localized Router', async () => {
  const app = setup(); let finish!: () => void; deleteCourse.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  expect(loadExit).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.delete' })); await screen.findByRole('dialog');
  expect(loadExit).not.toHaveBeenCalled(); fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'common.actions.delete' }));
  await waitFor(() => expect(deleteCourse).toHaveBeenCalledTimes(1)); expect(remove(1)).toBeDisabled(); expect(drag(1)).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('button', { name: 'videos.courseDetail.editTitle' })).toBeDisabled(); expect(screen.getByLabelText('videos.courseDetail.pickFromLibrary')).toBeDisabled();
  expect(screen.getByTestId('selected')).toHaveTextContent('1'); await act(async () => { finish(); }); await screen.findByText('Course list after exit');
  expect(app.router.state.location.pathname).toBe('/en/videos/courses'); expect(save).not.toHaveBeenCalled(); expect(deleteCourse).toHaveBeenCalledExactlyOnceWith(42, 'delete', 'en', expect.any(AbortSignal));
});

it('routes the prepared share action to its original dialog and refreshes without affecting selection', async () => {
  globalThis.__setMockAuthSession({ user: { id: 'member', name: 'Member', email: 'member@example.test' } }); const app = setup(); let slug = 'private-slug';
  const read = vi.fn(() => ({ id: 42, name: app.frame.name, description: '', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 2, videos: [], access_role: 'owner', share_slug: slug }));
  const create = vi.fn(({ shareSlug }: { shareSlug: string }) => { slug = shareSlug; return { share_slug: slug }; });
  globalThis.__setTrpcHandler('courses.get', read); globalThis.__setTrpcHandler('courses.createShare', create);
  expect(read).not.toHaveBeenCalled(); expect(screen.queryByText(/private-slug/)).not.toBeInTheDocument();
  const trigger = screen.getByRole('button', { name: 'videos.courseDetail.shareOpen' }); trigger.focus(); fireEvent.click(trigger);
  await screen.findByRole('dialog', { name: 'videos.courseDetail.share.title' }); expect(screen.queryByLabelText('videos.courses.nameLabel')).not.toBeInTheDocument();
  expect(remove(1)).toBeDisabled(); expect(screen.getByRole('button', { name: 'videos.courseDetail.delete' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'videos.courseDetail.editTitle' })).toBeDisabled(); expect(screen.getByLabelText('videos.courseDetail.pickFromLibrary')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('videos.courseDetail.shareSlugPlaceholder'), { target: { value: 'new-slug' } }); fireEvent.click(screen.getByRole('button', { name: 'common.actions.save' }));
  await waitFor(() => expect(create).toHaveBeenCalledExactlyOnceWith({ id: 42, shareSlug: 'new-slug' })); await waitFor(() => expect(app.main).toHaveBeenCalledTimes(1));
  expect(await screen.findByText(/\/share\/new-slug$/)).toBeVisible(); expect(screen.getByTestId('selected')).toHaveTextContent('1');
  fireEvent.click(screen.getByRole('button', { name: 'common.actions.close' })); await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument()); expect(trigger).toHaveFocus(); expect(remove(1)).not.toBeDisabled();
});


it('opens participants from the prepared menu, shares the course lease and refreshes after invite', async () => {
  globalThis.__setMockAuthSession({ user: { id: 'member', name: 'Member', email: 'member@example.com' } });
  globalThis.__setTrpcHandler('courses.get', () => ({ id: 42, name: 'Course', description: '', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 2, videos: [], access_role: 'owner' }));
  const participants = vi.fn().mockResolvedValue({ members: [], invitations: [] }); const invite = vi.fn().mockResolvedValue({ results: [] });
  globalThis.__setTrpcHandler('courseMemberships.participants', participants); globalThis.__setTrpcHandler('courseMemberships.invite', invite);
  const app = setup(); expect(participants).not.toHaveBeenCalled();
  const trigger = screen.getByRole('button', { name: 'videos.courseMembers.open' }); trigger.focus(); fireEvent.click(trigger);
  await screen.findByRole('dialog', { name: 'videos.courseMembers.title' }); expect(screen.queryByLabelText('videos.courses.nameLabel')).not.toBeInTheDocument();
  expect(remove(1)).toBeDisabled(); expect(screen.getByRole('button', { name: 'videos.courseDetail.shareOpen' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('videos.courseMembers.emailLabel'), { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'videos.courseMembers.invite' }));
  await waitFor(() => expect(invite).toHaveBeenCalledExactlyOnceWith({ courseId: 42, emails: ['new@example.com'] }));
  await waitFor(() => expect(app.main).toHaveBeenCalledTimes(1)); expect(screen.getByTestId('selected')).toHaveTextContent('1');
  fireEvent.click(within(screen.getByRole('dialog', { name: 'videos.courseMembers.title' })).getByRole('button', { name: 'common.actions.close' }));
  await waitFor(() => expect(trigger).toHaveFocus()); expect(remove(1)).toBeEnabled();
});

it('opens the original dashboard from its prepared menu and restores focus without replacing media', async () => {
  globalThis.__setMockAuthSession({ user: { id: 'member', name: 'Member', email: 'member@example.com' } });
  globalThis.__setTrpcHandler('courses.get', () => ({ id: 42, name: 'Course', description: '', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 2, videos: [], access_role: 'owner' }));
  const analytics = vi.fn().mockResolvedValue({ summary: { total_questions: 24, date_range: { first: null, last: null } }, time_series: [], feedback: { good: 12, bad: 2, none: 10 } });
  globalThis.__setTrpcHandler('chat.analytics', analytics); const app = setup(); const media = screen.getByTestId('media-1');
  expect(analytics).not.toHaveBeenCalled(); const trigger = screen.getByRole('button', { name: 'dashboard.button' }); trigger.focus(); fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: 'dashboard.title' }); await within(dialog).findByRole('heading', { name: 'dashboard.feedback.title' });
  expect(analytics).toHaveBeenCalledExactlyOnceWith({ courseId: 42 }); expect(remove(1)).toBeDisabled(); expect(screen.getByRole('button', { name: 'videos.courseMembers.open' })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'common.actions.close' })); await waitFor(() => expect(trigger).toHaveFocus()); expect(remove(1)).toBeEnabled();
  expect(screen.getByTestId('media-1')).toBe(media); expect(app.main).not.toHaveBeenCalled();
});

it.each(['videos.courseDetail.shareOpen', 'videos.courseMembers.open', 'dashboard.button', 'videos.courseDetail.editTitle'])('returns %s to the visible management trigger after its original dialog closes', async label => {
  globalThis.__setMockAuthSession({ user: { id: 'member', name: 'Member', email: 'member@example.com' } });
  globalThis.__setTrpcHandler('courses.get', () => ({ id: 42, name: 'Course', description: '', display_order: 0, created_at: '2026-09-23T00:00:00Z', video_count: 2, videos: [], access_role: 'owner', share_slug: 'slug' }));
  globalThis.__setTrpcHandler('courseMemberships.participants', () => ({ members: [], invitations: [] }));
  globalThis.__setTrpcHandler('chat.analytics', () => ({ summary: { total_questions: 0, date_range: { first: null, last: null } }, time_series: [], feedback: { good: 0, bad: 0, none: 0 } }));
  setup([1, 2], true, true); const trigger = screen.getByRole('button', { name: 'videos.courseDetail.manage' }); const media = screen.getByTestId('media-1');
  expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument(); trigger.focus(); fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'videos.courseDetail.shareOpen' })).toHaveFocus());
  fireEvent.click(screen.getByRole('button', { name: label })); const dialog = await screen.findByRole('dialog');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  const closeLabel = label === 'videos.courseDetail.editTitle' ? 'common.actions.cancel' : 'common.actions.close';
  fireEvent.click(within(dialog).getByRole('button', { name: closeLabel }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument()); expect(trigger).toHaveFocus();
  expect(screen.getByTestId('media-1')).toBe(media);
});

it('keeps delete confirmation outside the collapsed menu and returns cancellation to the visible trigger', async () => {
  setup([1, 2], true, true); const trigger = screen.getByRole('button', { name: 'videos.courseDetail.manage' }); trigger.focus(); fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'videos.courseDetail.delete' }));
  const dialog = await screen.findByRole('dialog', { name: 'confirmations.deleteCourse' });
  expect(trigger).toHaveAttribute('aria-expanded', 'false'); expect(deleteCourse).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'common.actions.cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument()); expect(trigger).toHaveFocus(); expect(deleteCourse).not.toHaveBeenCalled();
});

it('shows only the original leave action for a member in the complete actions area', () => {
  setup([1, 2], false, true); expect(screen.getByRole('button', { name: 'videos.courseDetail.leave' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'videos.courseDetail.manage' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'videos.courseDetail.shareOpen' })).not.toBeInTheDocument();
});

it.each(['ja', 'en'] as const)('keeps the original masthead and localized course-list Router link: %s', async locale => {
  const app = setup([1, 2], true, true); app.frame.locale = locale; await app.refresh();
  const header = screen.getByRole('banner'); expect(within(header).getByRole('heading', { level: 1, name: 'Course' })).toHaveAttribute('title', 'Course');
  const brand = within(header).getByRole('link', { name: 'VideoQ' }); expect(brand).toHaveClass('site-header-logo', 'text-std-20B-150');
  expect(brand).toHaveAttribute('href', locale === 'en' ? '/en/videos/courses' : '/videos/courses');
  expect(within(header).getByRole('button', { name: 'videos.courseDetail.manage' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(brand); await screen.findByText('Course list after exit'); expect(app.router.state.location.pathname).toBe(locale === 'en' ? '/en/videos/courses' : '/videos/courses');
});
