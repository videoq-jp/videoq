import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, it, vi } from 'vitest';
import type { TFunction } from 'i18next';
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router';
import { CourseSelection, CourseMediaSlot, useCourseSelection } from './CourseSelection';
import { CourseViewer, CourseViewerToggle, CourseViewerViewport } from './CourseViewer';
import { ServerCourseLearning } from './ServerCourseLearning';
import type { CourseQaIslandProps } from './course-qa-contract';
import type { PreparedCourseVideo } from './course-selection-contract';
const { loadQa, received } = vi.hoisted(() => ({ loadQa: vi.fn(), received: vi.fn() }));
vi.mock('./course-qa-loader', () => ({ loadCourseQa: loadQa }));
vi.unmock('react-router');
const t = ((key: string) => key) as TFunction;
function Qa(props: CourseQaIslandProps) {
  received(props);
  const [draft, setDraft] = useState('');
  return <><input aria-label="Question draft" value={draft} onChange={event => setDraft(event.target.value)} /><span>QA video {props.videoId}: {props.videoTitle}</span><button onClick={() => { if (props.admitted) props.onVideoPlay(2, '00:01:30'); }}>Play QA citation</button></>;
}
function prepared(id: number): PreparedCourseVideo {
  return { kind: 'file', playback: { id, source_type: 'uploaded' }, media: <video data-testid={`media-${id}`} controls src={`/lesson-${id}.mp4`} />,
    heading: <h2>Video {id}</h2>, overview: <p>Server overview {id}</p> };
}
function Controls() { const selection = useCourseSelection(); return <button onClick={() => selection.select(2)}>Select video 2</button>; }
function setup() {
  const frame = { subject: 'member', courseId: 42, locale: 'ja' as 'ja' | 'en', revision: 1, enabled: true };
  function Page() {
    const state = useLoaderData<typeof frame>();
    return <CourseSelection subject={state.subject} courseId={state.courseId} snapshot={`snapshot-${state.revision}`} action="/selection" enabled={state.enabled}
      videos={[{ id: 1, title: 'Video 1' }, { id: 2, title: 'Video 2' }]} initial={prepared(1)} loading={<p>Loading selected</p>} failure={<p>Selection failure</p>} retry={<button>Retry selection</button>}>
      <CourseViewer><Controls /><CourseViewerViewport><CourseMediaSlot /></CourseViewerViewport><CourseViewerToggle expanded={<button>Hide player</button>} collapsed={<button>Show player</button>} />
        <ServerCourseLearning subject={state.subject} courseId={state.courseId} locale={state.locale} t={t} />
      </CourseViewer>
    </CourseSelection>;
  }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: () => ({ ...frame }), element: <Page /> }, { path: '/selection', loader: ({ request }) => {
    const url = new URL(request.url);
    return { selection: { ok: true, view: url.searchParams.get('_view'), request: url.searchParams.get('_request'), courseId: frame.courseId, videoId: 2, subject: frame.subject, ...prepared(2) } };
  } }], { hydrationData: { loaderData: { main: { ...frame } } } });
  const rendered = render(<RouterProvider router={router} />);
  return { ...rendered, frame, refresh: async () => { frame.revision++; await act(async () => { await router.revalidate(); }); } };
}
const qaTab = () => screen.getByRole('tab', { name: 'videos.shared.tabs.qa' });
const overviewTab = () => screen.getByRole('tab', { name: 'videos.shared.tabs.overview' });
beforeEach(() => {
  loadQa.mockReset().mockResolvedValue({ default: Qa }); received.mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(); vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('renders the prepared overview and original panel geometry without loading QA dependencies', () => {
  setup(); expect(loadQa).not.toHaveBeenCalled();
  expect(overviewTab()).toHaveAttribute('aria-selected', 'true');
  const overview = document.getElementById(overviewTab().getAttribute('aria-controls')!)!;
  expect(overview).toBeVisible(); expect(overview).toHaveClass('p-4', 'lg:p-6');
  expect(overview).toHaveAttribute('aria-labelledby', overviewTab().id);
  expect(screen.getByText('Server overview 1')).toBeVisible();
  const qa = document.getElementById(qaTab().getAttribute('aria-controls')!)!;
  expect(qa).toHaveAttribute('hidden'); expect(qa).toHaveClass('px-4', 'lg:px-6');
});

it('loads QA only on activation and retains its draft across tabs and selected-video changes', async () => {
  setup(); fireEvent.click(qaTab()); const draft = await screen.findByLabelText('Question draft');
  fireEvent.change(draft, { target: { value: 'What does this mean?' } });
  expect(loadQa).toHaveBeenCalledTimes(1);
  fireEvent.click(overviewTab()); expect(draft).not.toBeVisible();
  expect(received.mock.lastCall![0]).toMatchObject({ active: false, admitted: true });
  fireEvent.click(screen.getByRole('button', { name: 'Select video 2' }));
  await screen.findByTestId('media-2'); expect(screen.getByText('Server overview 2')).toBeVisible();
  fireEvent.click(qaTab());
  expect(screen.getByLabelText('Question draft')).toBe(draft);
  expect(draft).toHaveValue('What does this mean?');
  expect(screen.getByText('QA video 2: Video 2')).toBeVisible();
  expect(loadQa).toHaveBeenCalledTimes(1);
});

it('keeps keyboard focus and citation playback connected to the original viewer', async () => {
  setup(); overviewTab().focus(); fireEvent.keyDown(overviewTab(), { key: 'ArrowRight' });
  expect(qaTab()).toHaveFocus(); await screen.findByLabelText('Question draft');
  fireEvent.click(screen.getByRole('button', { name: 'Hide player' }));
  fireEvent.click(screen.getByRole('button', { name: 'Play QA citation' }));
  expect(screen.getByRole('button', { name: 'Hide player' })).toHaveAttribute('aria-expanded', 'true');
  const media = await screen.findByTestId<HTMLVideoElement>('media-2'); fireEvent.canPlay(media);
  expect(media.currentTime).toBe(90); expect(media.play).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(qaTab(), { key: 'Home' }); expect(overviewTab()).toHaveFocus();
});

it('shows the prepared loading state, recovers a failed module load and retries a fresh lazy component', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let reject!: (error: Error) => void;
  loadQa.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  setup(); fireEvent.click(qaTab());
  expect(screen.getByText('qa.loading')).toBeVisible();
  await act(async () => { reject(new Error('Chunk unavailable')); });
  expect(await screen.findByText('qa.loadError')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'chat.retry' }));
  expect(await screen.findByLabelText('Question draft')).toBeVisible();
  expect(loadQa).toHaveBeenCalledTimes(2);
});

it('retains drafts while admission is suspended and blocks new QA activation until ready', async () => {
  const app = setup(); app.frame.enabled = false; await app.refresh();
  fireEvent.click(qaTab()); expect(loadQa).not.toHaveBeenCalled();
  app.frame.enabled = true; await app.refresh(); fireEvent.click(qaTab());
  const draft = await screen.findByLabelText('Question draft'); fireEvent.change(draft, { target: { value: 'Keep my question' } });
  app.frame.enabled = false; await app.refresh();
  expect(received.mock.lastCall![0]).toMatchObject({ admitted: false });
  expect(document.getElementById(qaTab().getAttribute('aria-controls')!)).toHaveAttribute('inert');
  fireEvent.click(screen.getByRole('button', { name: 'Play QA citation' }));
  expect(screen.queryByTestId('media-2')).not.toBeInTheDocument();
  app.frame.enabled = true; await app.refresh();
  expect(screen.getByLabelText('Question draft')).toBe(draft); expect(draft).toHaveValue('Keep my question');
});

it.each(['owner', 'course', 'locale'] as const)('resets private learning state and lazy lifetime when %s changes', async changed => {
  const app = setup(); fireEvent.click(qaTab()); const draft = await screen.findByLabelText('Question draft');
  fireEvent.change(draft, { target: { value: 'Old private draft' } });
  if (changed === 'owner') app.frame.subject = 'another';
  if (changed === 'course') app.frame.courseId = 43;
  if (changed === 'locale') app.frame.locale = 'en';
  await app.refresh();
  expect(overviewTab()).toHaveAttribute('aria-selected', 'true'); expect(screen.queryByLabelText('Question draft')).not.toBeInTheDocument();
  fireEvent.click(qaTab()); const fresh = await screen.findByLabelText('Question draft');
  expect(fresh).toHaveValue(''); expect(fresh).not.toBe(draft); expect(loadQa).toHaveBeenCalledTimes(2);
  expect(received.mock.lastCall![0]).toMatchObject({ subject: app.frame.subject, courseId: app.frame.courseId, locale: app.frame.locale });
});

it('cannot mount a late module response after the owning learning view unmounts', async () => {
  let finish!: (module: { default: typeof Qa }) => void;
  loadQa.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const app = setup(); fireEvent.click(qaTab()); await waitFor(() => expect(loadQa).toHaveBeenCalledTimes(1));
  app.unmount(); await act(async () => { finish({ default: Qa }); });
  expect(received).not.toHaveBeenCalled();
});
