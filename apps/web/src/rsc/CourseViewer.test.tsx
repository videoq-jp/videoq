import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { TFunction } from 'i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { CourseViewer, CourseViewerRoot, CourseViewerPlayer, CourseViewerTabs, CourseViewerPanel, CourseViewerDesktopDetails, CourseViewerViewport, CourseViewerToggle, useCourseViewer } from './CourseViewer';
import { CourseSelection, useCourseSelection } from './CourseSelection';
import { ServerCourseViewerFrame, serverCourseViewerTabs } from './ServerCourseViewerFrame';
import type { PreparedCourseVideo } from './course-selection-contract';
vi.unmock('react-router');
const t = ((key: string) => key) as TFunction;
function prepared(id: number): PreparedCourseVideo {
  return { kind: 'file', playback: { id, source_type: 'uploaded' }, media: <video data-testid={`media-${id}`} controls src={`/lesson-${id}.mp4`} />,
    heading: <h2 title={`Video ${id}`}>Video {id}</h2>, overview: <p>Overview {id}</p> };
}
function Controls() {
  const viewer = useCourseViewer(), selection = useCourseSelection();
  return <><input aria-label="Question" onFocus={viewer.onComposerFocus} /><button onClick={() => { selection.playFromTime(2, '00:01:30'); viewer.revealPlayer(); }}>Play citation</button></>;
}
function setup() {
  const resource = vi.fn(({ request }: { request: Request }) => {
    const url = new URL(request.url);
    return { selection: { ok: true, view: url.searchParams.get('_view'), request: url.searchParams.get('_request'), courseId: 42, videoId: 2, subject: 'member', ...prepared(2) } };
  });
  const router = createMemoryRouter([{ path: '/', element: <CourseSelection subject="member" courseId={42} snapshot="initial" action="/selection" videos={[{ id: 1, title: 'Video 1' }, { id: 2, title: 'Video 2' }]} initial={prepared(1)} loading={<p>Loading</p>} failure={<p>Failed</p>} retry={<button>Retry</button>}>
    <CourseViewer><CourseViewerRoot template={<div data-testid="root" data-course-viewer className="flex h-dvh flex-col overflow-hidden bg-white">
      <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]">
        <CourseViewerPlayer template={<div data-testid="player" className="shrink-0 lg:min-h-0 lg:overflow-y-auto"><ServerCourseViewerFrame t={t} /><CourseViewerDesktopDetails><p>Desktop learning</p></CourseViewerDesktopDetails></div>} />
        <aside><CourseViewerTabs {...serverCourseViewerTabs(t)} /><div>
          <CourseViewerPanel tab="details" template={<div><p>Mobile learning</p></div>} />
          <CourseViewerPanel tab="videos" template={<div><p>Video list</p></div>} />
          <CourseViewerPanel tab="assistant" template={<div><Controls /></div>} />
        </div></aside>
      </main>
    </div>} /></CourseViewer>
  </CourseSelection> }, { path: '/selection', loader: resource }]);
  const rendered = render(<RouterProvider router={router} />);
  return { ...rendered, resource };
}
beforeEach(() => {
  vi.stubGlobal('innerWidth', 1280);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const tab = (id: string) => screen.getByRole('tab', { name: `videos.shared.tabs.${id}` });
const toggle = (expanded: boolean) => screen.getByRole('button', { name: `videos.shared.${expanded ? 'hidePlayer' : 'showPlayer'}` });
function resize(width: number) { act(() => { vi.stubGlobal('innerWidth', width); fireEvent.resize(window); }); }

it('keeps original prepared player mounted across collapse and uses desktop/mobile tab and focus behavior', () => {
  setup();
  const media = screen.getByTestId<HTMLVideoElement>('media-1'); media.currentTime = 38;
  expect(tab('assistant')).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Desktop learning')).toBeInTheDocument();
  expect(screen.queryByText('Mobile learning')).not.toBeInTheDocument();
  fireEvent.focus(screen.getByLabelText('Question'));
  expect(toggle(true)).toHaveAttribute('aria-expanded', 'true');
  resize(600);
  expect(screen.queryByText('Desktop learning')).not.toBeInTheDocument();
  expect(screen.getByText('Mobile learning')).toBeInTheDocument();
  fireEvent.focus(screen.getByLabelText('Question'));
  const expand = toggle(false), controls = expand.getAttribute('aria-controls')!;
  expect(document.getElementById(controls)).toHaveClass('hidden', 'lg:block');
  expect(document.getElementById(controls)).toContainElement(media);
  expect(media.currentTime).toBe(38);
  fireEvent.click(expand);
  expect(screen.getByTestId('media-1')).toBe(media);
  expect(toggle(true)).toHaveAttribute('aria-controls', controls);
  expect(media.currentTime).toBe(38);
  expect(media.pause).not.toHaveBeenCalled();
});

it('preserves tab keyboard navigation, ARIA relationships and the original resize fallback', () => {
  setup();
  const assistant = tab('assistant'); assistant.focus();
  fireEvent.keyDown(assistant, { key: 'ArrowRight' });
  expect(tab('videos')).toHaveFocus();
  const videosPanel = document.getElementById(tab('videos').getAttribute('aria-controls')!)!;
  expect(videosPanel).toHaveAttribute('aria-labelledby', tab('videos').id);
  expect(videosPanel).not.toHaveClass('invisible');
  expect(document.getElementById(assistant.getAttribute('aria-controls')!)).toHaveClass('invisible');
  resize(600);
  fireEvent.keyDown(tab('videos'), { key: 'End' });
  expect(tab('details')).toHaveFocus();
  expect(tab('details')).toHaveAttribute('aria-selected', 'true');
  resize(1280);
  expect(screen.queryByRole('tab', { name: 'videos.shared.tabs.details' })).not.toBeInTheDocument();
  expect(tab('assistant')).toHaveAttribute('aria-selected', 'true');
  resize(600);
  expect(tab('details')).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(tab('details'), { key: 'ArrowRight' }); expect(tab('assistant')).toHaveFocus();
  fireEvent.keyDown(tab('assistant'), { key: 'ArrowLeft' }); expect(tab('details')).toHaveFocus();
  fireEvent.keyDown(tab('details'), { key: 'Home' }); expect(tab('assistant')).toHaveFocus();
});

it('reveals playback and resets both scroll containers for a citation while waiting for the correct selected media', async () => {
  const app = setup(); resize(600);
  fireEvent.focus(screen.getByLabelText('Question'));
  const root = screen.getByTestId('root'), player = screen.getByTestId('player'); root.scrollTop = 60; player.scrollTop = 80;
  fireEvent.click(screen.getByRole('button', { name: 'Play citation' }));
  expect(toggle(true)).toHaveAttribute('aria-expanded', 'true');
  expect(root.scrollTop).toBe(0); expect(player.scrollTop).toBe(0);
  const media = await screen.findByTestId<HTMLVideoElement>('media-2');
  fireEvent.canPlay(media);
  await waitFor(() => expect(media.play).toHaveBeenCalledTimes(1));
  expect(media.currentTime).toBe(90); expect(app.resource).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading')).toHaveTextContent('Video 2');
});

it('follows unscaled visual viewport height without changing the prepared root classes', () => {
  const viewport = Object.assign(new EventTarget(), { height: 700, scale: 1 });
  vi.stubGlobal('visualViewport', viewport);
  setup();
  const root = screen.getByTestId('root');
  expect(root).toHaveStyle({ height: '700px' });
  expect(root).toHaveClass('h-dvh', 'overflow-hidden');
  act(() => { viewport.height = 450; viewport.dispatchEvent(new Event('resize')); });
  expect(root).toHaveStyle({ height: '450px' });
  act(() => { viewport.scale = 2; viewport.dispatchEvent(new Event('resize')); });
  expect(root.style.height).toBe('');
});


it('hydrates a narrow viewport from the desktop server snapshot without replacing media', async () => {
  vi.stubGlobal('innerWidth', 600);
  const app = <CourseViewer><CourseViewerViewport><video data-testid="hydrated-media" controls src="/lesson.mp4" /></CourseViewerViewport>
    <CourseViewerToggle expanded={<button>Hide player</button>} collapsed={<button>Show player</button>} />
    <CourseViewerDesktopDetails><p>Desktop-only details</p></CourseViewerDesktopDetails>
    <CourseViewerPanel tab="details" template={<div>Mobile-only details</div>} />
  </CourseViewer>;
  const container = document.createElement('div'); document.body.append(container);
  container.innerHTML = renderToString(app);
  expect(container).toHaveTextContent('Desktop-only details');
  expect(container).not.toHaveTextContent('Mobile-only details');
  const original = container.querySelector('video')!; original.currentTime = 45;
  const recoverable = vi.fn(); let root!: ReturnType<typeof hydrateRoot>;
  try {
    await act(async () => { root = hydrateRoot(container, app, { onRecoverableError: recoverable }); });
    expect(recoverable).not.toHaveBeenCalled();
    expect(container.querySelector('video')).toBe(original);
    expect(original.currentTime).toBe(45);
    expect(container).not.toHaveTextContent('Desktop-only details');
    expect(container).toHaveTextContent('Mobile-only details');
    const button = container.querySelector('button')!;
    expect(document.getElementById(button.getAttribute('aria-controls')!)).toContainElement(original);
  } finally { if (root) await act(async () => root.unmount()); container.remove(); }
});
