import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, data, RouterProvider, useLoaderData, useLocation } from 'react-router';
import { CourseSelection, CourseMediaSlot, CourseHeadingSlot, CourseOverviewSlot, CourseSelectionStatus, useCourseSelection } from './CourseSelection';
import { shouldRevalidate } from './course-selection-route';
import { SessionBoundary } from './SessionBoundary';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import type { PreparedCourseVideo } from './course-selection-contract';
vi.unmock('react-router');
beforeEach(() => { vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); vi.spyOn(document, 'hasFocus').mockReturnValue(true); vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(); vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });
function prepared(id: number | null, youtube = false): PreparedCourseVideo {
  return { kind: id === null ? 'placeholder' : youtube ? 'youtube' : 'file', playback: id === null ? null : { id, source_type: youtube ? 'youtube' : 'uploaded' },
    media: id === null ? <p>Empty player</p> : youtube ? <iframe data-testid={`media-${id}`} title={`Frame ${id}`} src={`https://www.youtube.com/embed/${id}`} /> : <video data-testid={`media-${id}`} controls src={`/media-${id}.mp4`} />,
    heading: <h2 title={`Video ${id}`}>Video {id}</h2>, overview: <p>Overview {id}</p>,
  };
}
function Controls() {
  const selection = useCourseSelection();
  return <><button onClick={() => selection.select(2)}>Select 2</button><button onClick={() => selection.select(3)}>Select 3</button><button onClick={() => selection.playFromTime(2, '00:02:00')}>Citation 2</button><span data-testid="selected">{selection.selectedId}</span></>;
}
function setup(strict = false, rootAdmission = false) {
  const frame = { subject: 'member', courseId: 42, revision: 1, enabled: true, ids: [1, 2, 3], youtube: false };
  const snapshot = () => ({ ...frame, ids: [...frame.ids] });
  const reply = (request: Request) => {
    const url = new URL(request.url), videoId = Number(url.searchParams.get('_video'));
    return { selection: { ok: true as const, view: url.searchParams.get('_view')!, request: url.searchParams.get('_request')!, courseId: frame.courseId, videoId, subject: frame.subject, ...prepared(videoId, frame.youtube), overview: <p>{`Overview ${videoId}${frame.revision === 1 ? '' : ` r${frame.revision}`}`}</p> } };
  };
  type Reply = ReturnType<typeof reply>;
  type Failure = { selection: { ok: false; view: string; request: string; courseId: number; videoId: number; missing: boolean } };
  let respond: (request: Request) => Reply | Failure | Promise<Reply | Failure> = reply;
  const resource = vi.fn(async ({ request }: { request: Request }) => {
    const result = await respond(request);
    return data(result, { status: result.selection.ok ? 200 : result.selection.missing ? 404 : 503 });
  });
  const main = vi.fn(snapshot);
  function Frame() {
    const state = useLoaderData<typeof frame>(), location = useLocation();
    const selection = <CourseSelection subject={state.subject} courseId={state.courseId} snapshot={`snapshot-${state.revision}`} action={`${location.pathname}/_selection`}
      enabled={state.enabled} videos={state.ids.map(id => ({ id, title: `Video ${id}` }))} initial={prepared(state.ids[0] ?? null, state.youtube)}
      loading={<p>Loading selected</p>} failure={<p role="alert">Unavailable</p>} retry={<button>Retry</button>}>
      <Controls /><CourseSelectionStatus /><CourseHeadingSlot /><CourseMediaSlot /><CourseOverviewSlot />
    </CourseSelection>;
    return rootAdmission ? <SessionBoundary subject={state.subject} expiresAt="2099-01-01T00:00:00Z" snapshot={`root-${state.revision}`}
      login="/login" checkingLabel="Checking session" failureLabel="Session failure" retryLabel="Retry session" refresh={async () => { await router.revalidate(); }}>{selection}</SessionBoundary> : selection;
  }
  const router = createMemoryRouter([{ id: 'main', path: '/courses/42', loader: main, element: <Frame /> }, { path: '/courses/43', loader: main, element: <Frame /> }, { path: '/en/courses/42', loader: main, element: <Frame /> }, { path: '/courses/:id/_selection', loader: resource, shouldRevalidate }, { path: '/en/courses/:id/_selection', loader: resource, shouldRevalidate }, { path: '/elsewhere', element: <p>Another screen</p> }], { initialEntries: ['/courses/42'], hydrationData: { loaderData: { main: snapshot() } } });
  render(strict ? <StrictMode><RouterProvider router={router} /></StrictMode> : <RouterProvider router={router} />);
  return { frame, router, resource, main, reply, respond: (handler: typeof respond) => { respond = handler; } };
}
function failure(request: Request, missing = false) {
  const url = new URL(request.url);
  return { selection: { ok: false as const, view: url.searchParams.get('_view')!, request: url.searchParams.get('_request')!, courseId: 42, videoId: Number(url.searchParams.get('_video')), missing } };
}
describe('selected Server view through real Router fetchers', () => {
  it('restores the paused native position after root verification without autoplay or an extra selection read', async () => {
    const app = setup(false, true);
    const original = screen.getByTestId<HTMLVideoElement>('media-1'); original.currentTime = 45;
    fireEvent.blur(window);
    expect(screen.queryByTestId('media-1')).not.toBeInTheDocument();
    app.frame.revision++; fireEvent.focus(window);
    const resumed = await screen.findByTestId<HTMLVideoElement>('media-1');
    expect(resumed).not.toBe(original);
    fireEvent.canPlay(resumed);
    expect(resumed.currentTime).toBe(45);
    expect(resumed.play).not.toHaveBeenCalled();
    expect(app.resource).not.toHaveBeenCalled();
    resumed.currentTime = 49; fireEvent.canPlay(resumed);
    expect(resumed.currentTime).toBe(49);
  });


  it('uses the real root admission gate to pause media, reject a late citation response and resume after a committed check', async () => {
    const app = setup(false, true);
    const initial = screen.getByTestId<HTMLVideoElement>('media-1');
    let finish!: () => void;
    app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Citation 2' }));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    fireEvent.blur(window);
    expect(screen.queryByTestId('media-1')).not.toBeInTheDocument();
    expect(initial.pause).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Select 3'));
    expect(app.resource).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
    app.respond(app.reply); app.frame.revision++;
    fireEvent.focus(window);
    const selected = await screen.findByTestId<HTMLVideoElement>('media-2');
    expect(selected).toBeVisible();
    fireEvent.canPlay(selected);
    expect(selected.play).not.toHaveBeenCalled();
    expect(selected.currentTime).toBe(0);
    expect(screen.getByTestId('selected')).toHaveTextContent('2');
  });

  it.each([false, true])('uses the initial prepared view without another fetch and binds the selected native video: strict=%s', async strict => {
    const app = setup(strict), original = screen.getByTestId('media-1');
    expect(app.resource).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Select 2' }));
    expect(await screen.findByTestId('media-2')).toHaveAttribute('src', '/media-2.mp4');
    expect(original).not.toBeInTheDocument(); expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(screen.getByText('Overview 2')).toBeVisible(); expect(app.resource).toHaveBeenCalledTimes(1);
    expect(app.router.state.location.pathname).toBe('/courses/42');
  });
  it('does not display a late response for a superseded selection', async () => {
    const app = setup(), pending = new Map<number, () => void>();
    app.respond(request => { const result = app.reply(request); return new Promise(resolve => { pending.set(result.selection.videoId, () => resolve(result)); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await waitFor(() => expect(pending.has(2)).toBe(true));
    expect(screen.getByRole('heading')).toHaveTextContent('Video 2'); expect(screen.queryByTestId('media-1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Select 3' })); await waitFor(() => expect(pending.has(3)).toBe(true));
    await act(async () => { pending.get(3)!(); }); expect(await screen.findByTestId('media-3')).toBeVisible();
    await act(async () => { pending.get(2)!(); }); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
    expect(screen.getByText('Overview 3')).toBeVisible();
  });
  it('waits for the correct bound native element before consuming a citation seek', async () => {
    const app = setup(); let finish!: () => void;
    app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
    const old = screen.getByTestId<HTMLVideoElement>('media-1');
    fireEvent.click(screen.getByRole('button', { name: 'Citation 2' })); await waitFor(() => expect(finish).toBeTypeOf('function'));
    fireEvent.canPlay(old); expect(old.currentTime).toBe(0);
    await act(async () => { finish(); }); const current = await screen.findByTestId<HTMLVideoElement>('media-2');
    fireEvent.canPlay(current); expect(current.currentTime).toBe(120); expect(current.play).toHaveBeenCalledTimes(1);
    current.currentTime = 125; fireEvent.canPlay(current); expect(current.currentTime).toBe(125);
  });
  it('renders recoverable failure and retries with a fresh request token', async () => {
    const app = setup(); app.respond(request => failure(request));
    fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
    expect(screen.queryByTestId('media-1')).not.toBeInTheDocument();
    const first = new URL(app.resource.mock.calls[0][0].request.url).searchParams.get('_request');
    app.respond(app.reply); fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('media-2')).toBeVisible();
    expect(new URL(app.resource.mock.calls[1][0].request.url).searchParams.get('_request')).not.toBe(first);
  });
  it('rejects a response from another account and requests a root session check', async () => {
    const app = setup(), check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
    try {
      app.respond(request => { const result = app.reply(request); result.selection.subject = 'another'; return result; });
      fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId('media-2')).not.toBeInTheDocument(); expect(screen.getByRole('alert')).toBeVisible();
    } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
  });
  it('abandons a pending view on navigation and cannot insert its late reply', async () => {
    const app = setup(); let finish!: () => void;
    app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await waitFor(() => expect(finish).toBeTypeOf('function'));
    await act(async () => { await app.router.navigate('/elsewhere'); }); await act(async () => { finish(); });
    expect(screen.getByText('Another screen')).toBeVisible(); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument(); expect(app.resource).toHaveBeenCalledTimes(1);
  });
  it('clears the previous range when the course becomes empty', async () => {
    const app = setup(); fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await screen.findByTestId('media-2');
    app.frame.ids = []; app.frame.revision++;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('Empty player')).toBeVisible(); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it.each(['courseId', 'videoId', 'request', 'playback'] as const)('rejects mismatched response %s', async field => {
    const app = setup(); app.respond(request => {
      const result = app.reply(request);
      if (field === 'request') result.selection.request = 'wrong-token';
      else if (field === 'playback') result.selection.playback = { id: 99, source_type: 'uploaded' };
      else result.selection[field] = 99;
      return result;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Select 2' }));
    expect(await screen.findByRole('alert')).toBeVisible(); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
  });
  it('refreshes an accepted selected view once while keeping its native player mounted', async () => {
    const app = setup(); fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); const original = await screen.findByTestId('media-2');
    app.frame.revision++;
    await act(async () => { await app.router.revalidate(); });
    expect(await screen.findByText('Overview 2 r2')).toBeVisible(); expect(screen.getByTestId('media-2')).toBe(original);
    expect(app.resource).toHaveBeenCalledTimes(2);
  });
  it('revalidates a missing membership once and falls back to an available video', async () => {
    const app = setup(); app.respond(request => {
      if (new URL(request.url).searchParams.get('_video') === '2') { app.frame.ids = [1, 3]; return failure(request, true); }
      return app.reply(request);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Select 2' }));
    await waitFor(() => expect(app.main).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('media-1')).toBeVisible(); expect(screen.getByTestId('selected')).toHaveTextContent('1');
    expect(screen.queryByTestId('media-2')).not.toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('unmounts media while disabled and cannot accept an old response when resumed', async () => {
    const app = setup(); let finish!: () => void;
    app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Citation 2' })); await waitFor(() => expect(finish).toBeTypeOf('function'));
    app.frame.enabled = false; app.respond(app.reply);
    await act(async () => { await app.router.revalidate(); });
    expect(screen.queryByTestId('media-1')).not.toBeInTheDocument(); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
    const count = app.resource.mock.calls.length; fireEvent.click(screen.getByRole('button', { name: 'Select 3' })); expect(app.resource).toHaveBeenCalledTimes(count);
    await act(async () => { finish(); }); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
    app.frame.enabled = true;
    await act(async () => { await app.router.revalidate(); });
    const resumed = await screen.findByTestId<HTMLVideoElement>('media-2');
    fireEvent.canPlay(resumed);
    expect(resumed.currentTime).toBe(0); expect(resumed.play).not.toHaveBeenCalled();
  });
  it('reloads a repeated YouTube citation without another Server selection fetch', async () => {
    const app = setup(); app.frame.youtube = true; await act(async () => { await app.router.revalidate(); });
    fireEvent.click(screen.getByRole('button', { name: 'Citation 2' })); const original = await screen.findByTestId('media-2');
    expect(original).toHaveAttribute('src', 'https://www.youtube.com/embed/2?autoplay=1&start=120');
    fireEvent.click(screen.getByRole('button', { name: 'Citation 2' }));
    await waitFor(() => expect(screen.getByTestId('media-2')).not.toBe(original)); expect(app.resource).toHaveBeenCalledTimes(1);
  });
  it('permits retry after timeout and cannot restore the timed-out view', async () => {
    vi.useFakeTimers();
    const app = setup(); let finish!: () => void;
    app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await Promise.resolve(); });
    expect(finish).toBeTypeOf('function');
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(screen.getByRole('alert')).toBeVisible(); expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
    app.frame.revision++; app.respond(app.reply);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); await vi.advanceTimersByTimeAsync(1); });
    expect(screen.getByTestId('media-2')).toBeVisible(); expect(screen.getByText('Overview 2 r2')).toBeVisible();
    await act(async () => { finish(); });
    expect(screen.getByText('Overview 2 r2')).toBeVisible(); expect(app.resource).toHaveBeenCalledTimes(2);
  });

  it.each(['owner', 'course', 'locale'])('does not carry a pending view into another %s scope', async scope => {
    const app = setup(); let finish!: () => void;
    app.respond(request => { const result = app.reply(request); return new Promise(resolve => { finish = () => resolve(result); }); });
    fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await waitFor(() => expect(finish).toBeTypeOf('function'));
    if (scope === 'owner') app.frame.subject = 'another';
    if (scope === 'course') app.frame.courseId = 43;
    const destination = scope === 'course' ? '/courses/43' : scope === 'locale' ? '/en/courses/42' : '/courses/42';
    if (scope === 'owner') { app.respond(app.reply); await act(async () => { await app.router.revalidate(); }); }
    else await act(async () => { await app.router.navigate(destination); });
    expect(screen.getByTestId('media-1')).toBeVisible();
    await act(async () => { finish(); }); expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('selected')).toHaveTextContent('1');
  });

  it('creates valid request tokens when randomUUID is unavailable', async () => {
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => { throw new Error('Unavailable'); });
    const app = setup(); fireEvent.click(screen.getByRole('button', { name: 'Select 2' })); await screen.findByTestId('media-2');
    const token = new URL(app.resource.mock.calls[0][0].request.url).searchParams.get('_request');
    expect(token).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  });

  it('retains the initial player and position when reordering changes the Server default video', async () => {
    const app = setup(), original = screen.getByTestId<HTMLVideoElement>('media-1'); original.currentTime = 45;
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    app.frame.ids = [2, 1, 3]; app.frame.revision++;
    await act(async () => { await app.router.revalidate(); });
    expect(await screen.findByText('Overview 1 r2')).toBeVisible();
    expect(screen.getByTestId('media-1')).toBe(original); expect(original.currentTime).toBe(45);
    expect(original.pause).not.toHaveBeenCalled(); expect(app.resource).toHaveBeenCalledTimes(1);
  });

});
