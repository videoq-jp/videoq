import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import { SharedCourseBoundary } from './SharedCourseBoundary';
import { SharedCourseSelection } from './SharedCourseSelection';
import { CourseMediaSlot, CourseOverviewSlot, CourseSelectionStatus, useCourseSelection } from './CourseSelection';
import type { PreparedCourseVideo } from './course-selection-contract';
import { shouldRevalidate } from './shared-course-selection-route';
import { SESSION_CHECK_EVENT } from '../lib/session-events';

vi.unmock('react-router');
function prepared(id: number): PreparedCourseVideo {
  return { kind: 'file', playback: { id, source_type: 'uploaded' }, media: <video data-testid={`media-${id}`} controls src={`/media-${id}.mp4`} />,
    heading: <h2>Video {id}</h2>, overview: <p>Overview {id}</p> };
}
function Controls() {
  const selection = useCourseSelection();
  return <><button onClick={() => selection.select(2)}>Select 2</button><button onClick={() => selection.select(3)}>Select 3</button></>;
}
function setup() {
  const frame = { slug: 'sample', courseId: 42, locale: 'en' as 'ja' | 'en', ids: [1, 2, 3] };
  let revision = 0;
  const snapshot = () => ({ ...frame, ids: [...frame.ids], snapshot: `view-${++revision}` });
  const reply = (request: Request) => {
    const url = new URL(request.url), videoId = Number(url.searchParams.get('_video'));
    return { selection: { ok: true as const, slug: frame.slug, courseId: frame.courseId, videoId, view: url.searchParams.get('_view')!, request: url.searchParams.get('_request')!, ...prepared(videoId) } };
  };
  type Reply = ReturnType<typeof reply>;
  type Failure = { selection: { ok: false; view: string; request: string; videoId: number; missing: boolean } };
  let respond: (request: Request) => Reply | Failure | Promise<Reply | Failure> = reply;
  const resource = vi.fn(async ({ request }: { request: Request }) => {
    const result = await respond(request);
    return data(result, { status: result.selection.ok ? 200 : result.selection.missing ? 404 : 503 });
  });
  const main = vi.fn(snapshot);
  function Frame() {
    const state = useLoaderData<ReturnType<typeof snapshot>>();
    return <SharedCourseBoundary {...state} checking={<p role="status">Checking shared link</p>} failure={<p role="alert">Shared check failed</p>} retry={<button>Retry shared link</button>}>
      <SharedCourseSelection {...state} action={`${state.locale === 'en' ? '/en' : ''}/share/${state.slug}/_selection`}
        videos={state.ids.map(id => ({ id, title: `Video ${id}` }))} initial={prepared(state.ids[0])}
        loading={<p>Loading selected</p>} failure={<p role="alert">Selection unavailable</p>} retry={<button>Retry selection</button>}>
        <Controls /><CourseSelectionStatus /><CourseMediaSlot /><CourseOverviewSlot />
      </SharedCourseSelection>
    </SharedCourseBoundary>;
  }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: main, element: <Frame /> },
    { path: '/share/:slug/_selection', loader: resource, shouldRevalidate }, { path: '/en/share/:slug/_selection', loader: resource, shouldRevalidate },
  ], { hydrationData: { loaderData: { main: snapshot() } } });
  render(<StrictMode><RouterProvider router={router} /></StrictMode>);
  return { frame, main, router, resource, reply, respond: (handler: typeof respond) => { respond = handler; } };
}
beforeEach(() => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(); vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('accepts a prepared public response without an authenticated subject', async () => {
  const app = setup(); expect(screen.getByTestId('media-1')).toBeVisible(); expect(app.resource).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Select 2' }));
  expect(await screen.findByTestId('media-2')).toBeVisible(); expect(screen.getByText('Overview 2')).toBeVisible();
  expect(app.resource).toHaveBeenCalledTimes(1);
});

it('reloads a selected noninitial video once after a new Server snapshot, without Router replay of its old nonce', async () => {
  const app = setup(); fireEvent.click(screen.getByRole('button', { name: 'Select 2' }));
  expect(await screen.findByTestId('media-2')).toBeVisible();
  app.respond(request => { const result = app.reply(request); result.selection.overview = <p>Refreshed overview</p>; return result; });
  await act(async () => { await app.router.revalidate(); });
  expect(await screen.findByText('Refreshed overview')).toBeVisible();
  expect(app.resource).toHaveBeenCalledTimes(2); expect(app.main).toHaveBeenCalledTimes(1);
});

it('rejects another shared capability even when request, course and video IDs match', async () => {
  const app = setup(); let wrong = true;
  app.respond(request => { const result = app.reply(request); if (wrong) { wrong = false; result.selection.slug = 'another'; result.selection.overview = <p>Wrong shared content</p>; } return result; });
  fireEvent.click(screen.getByRole('button', { name: 'Select 2' }));
  await waitFor(() => expect(app.main).toHaveBeenCalledTimes(1));
  expect(screen.queryByText('Wrong shared content')).not.toBeInTheDocument();
  expect(await screen.findByTestId('media-2')).toBeVisible();
  expect(app.resource).toHaveBeenCalledTimes(2);
});

it('revalidates a missing public video response without requiring a private course ID field', async () => {
  const app = setup(); app.respond(request => {
    const url = new URL(request.url); app.frame.ids = [1, 3];
    return { selection: { ok: false, missing: true, videoId: 2, view: url.searchParams.get('_view')!, request: url.searchParams.get('_request')! } };
  });
  fireEvent.click(screen.getByRole('button', { name: 'Select 2' }));
  await waitFor(() => expect(app.main).toHaveBeenCalledTimes(1));
  expect(await screen.findByTestId('media-1')).toBeVisible(); expect(app.resource).toHaveBeenCalledTimes(1);
});

it('pauses playback and discards held shared selection while verification is pending', async () => {
  const app = setup(); let finish!: () => void;
  app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
  fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(1));
  fireEvent.blur(window); fireEvent.click(screen.getByText('Select 3'));
  await act(async () => { finish(); }); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
  app.respond(app.reply); fireEvent.focus(window);
  expect(await screen.findByTestId('media-2')).toBeVisible(); expect(app.resource).toHaveBeenCalledTimes(2);
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});

it('aborts a held selection before root revalidation and never waits for or replays its old response', async () => {
  const app = setup(); let finish!: () => void, signal!: AbortSignal;
  app.respond(request => {
    signal = request.signal; const result = app.reply(request); result.selection.overview = <p>Obsolete response</p>;
    return new Promise(resolve => { finish = () => resolve(result); });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(1));
  app.respond(app.reply); fireEvent(window, new Event(SESSION_CHECK_EVENT));
  expect(signal.aborted).toBe(true);
  expect(await screen.findByTestId('media-2')).toBeVisible();
  expect(app.main).toHaveBeenCalledTimes(1); expect(app.resource).toHaveBeenCalledTimes(2);
  await act(async () => { finish(); });
  expect(screen.queryByText('Obsolete response')).not.toBeInTheDocument();
  expect(screen.getByText('Overview 2')).toBeVisible();
});

it.each(['slug', 'courseId', 'locale'] as const)('does not reuse an old %s selection after switching away and back', async field => {
  const app = setup(); let finish!: () => void;
  app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
  fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await waitFor(() => expect(app.resource).toHaveBeenCalledTimes(1));
  if (field === 'slug') app.frame.slug = 'another'; else if (field === 'courseId') app.frame.courseId = 43; else app.frame.locale = 'ja';
  fireEvent(window, new Event(SESSION_CHECK_EVENT));
  await waitFor(() => expect(app.main).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId('media-1')).toBeVisible());
  app.frame.slug = 'sample'; app.frame.courseId = 42; app.frame.locale = 'en';
  await act(async () => { await app.router.revalidate(); finish(); });
  expect(screen.getByTestId('media-1')).toBeVisible(); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
});
