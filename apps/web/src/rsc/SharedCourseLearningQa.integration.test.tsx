import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, data, RouterProvider, useLoaderData } from 'react-router';
import type { TFunction } from 'i18next';
import type { QaQuestion } from '@videoq/trpc';
import { ServerSharedCourseLearning, ServerSharedCourseLearningContent } from './ServerSharedCourseLearning';
import { SharedCourseBoundary } from './SharedCourseBoundary';
import { shouldRevalidate } from './shared-course-access-route';

vi.unmock('react-router');
const { selection, viewer, clients } = vi.hoisted(() => ({
  selection: { enabled: true, selectedId: 7, title: 'Lecture', playFromTime: vi.fn() },
  viewer: { revealPlayer: vi.fn(), onComposerFocus: vi.fn() },
  clients: [] as import('@tanstack/react-query').QueryClient[],
}));
vi.mock('../lib/queryClient', async importOriginal => {
  const actual = await importOriginal<typeof import('../lib/queryClient')>();
  return { ...actual, createAppQueryClient: () => {
    const client = actual.createAppQueryClient(); clients.push(client); return client;
  } };
});
vi.mock('./PreparedCourseSelection', () => ({ useCourseSelection: () => selection, CourseOverviewSlot: () => <p>Prepared overview</p> }));
vi.mock('./CourseViewer', () => ({ useCourseViewer: () => viewer }));
const t = ((key: string) => key) as TFunction;
const list = vi.fn(), ask = vi.fn(), get = vi.fn();
const question: QaQuestion = { id: '11111111-1111-4111-8111-111111111111', title: 'Saved question', body: 'Saved body',
  videoId: 7, videoTitle: 'Lecture', author: { name: 'A', instructor: false }, createdAt: '2026-11-30T00:00:00Z', updatedAt: '2026-11-30T00:00:00Z',
  featured: false, replyCount: 0, votes: 0, voted: false, canEdit: false, canDelete: false };
function setup() {
  const owner = { value: 'A' }, scope = { slug: 'qa-race', courseId: 42, locale: 'en' as const };
  const admittedOwners: string[] = [];
  const snapshot = () => ({ ...scope, snapshot: crypto.randomUUID() });
  const resource = vi.fn(({ request }: { request: Request }) => {
    admittedOwners.push(owner.value);
    const url = new URL(request.url);
    return data({ access: { ok: true, view: url.searchParams.get('_view'), request: url.searchParams.get('_request'),
      ...scope, subject: owner.value, expiresAt: '2099-01-01T00:00:00Z' } });
  });
  function Frame() {
    const current = useLoaderData<ReturnType<typeof snapshot>>(), [desktop, setDesktop] = useState(false);
    return <SharedCourseBoundary {...current} checking={<p>Checking</p>} failure={<p>Failed</p>} retry={<button>Retry</button>}>
      <ServerSharedCourseLearning {...current} action="/share/qa-race/_access" t={t}>
        <button onClick={() => setDesktop(value => !value)}>Resize</button>
        {desktop ? <section key="desktop"><ServerSharedCourseLearningContent /></section> : <aside key="mobile"><ServerSharedCourseLearningContent /></aside>}
      </ServerSharedCourseLearning>
    </SharedCourseBoundary>;
  }
  const router = createMemoryRouter([{ id: 'main', path: '/', loader: snapshot, element: <Frame /> },
    { path: '/share/:slug/_access', loader: resource, shouldRevalidate }], { hydrationData: { loaderData: { main: snapshot() } } });
  render(<RouterProvider router={router} />, { reactStrictMode: true });
  return { resource, admittedOwners, async switchOwner(next: string) {
    owner.value = next; globalThis.__setMockAuthSession({ user: { id: next } });
    await act(async () => { await router.revalidate(); });
    await screen.findByRole('button', { name: 'qa.ask' });
  } };
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
beforeEach(() => {
  clients.length = 0;
  list.mockReset().mockResolvedValue({ items: [], total: 0, canPost: true, canModerate: false });
  ask.mockReset(); get.mockReset().mockResolvedValue({ question, replies: [], replyTotal: 0, canPost: true, canModerate: false });
  globalThis.__setMockAuthSession({ user: { id: 'A' } });
  globalThis.__setTrpcHandler('qa.list', list);
  globalThis.__setTrpcHandler('qa.ask', ask);
  globalThis.__setTrpcHandler('qa.get', get);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('applies one delayed write success through the real QA bridge after same-owner resize', async () => {
  let release!: () => void;
  ask.mockImplementation(() => new Promise(resolve => { release = () => resolve({ id: question.id }); }));
  const app = setup();
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  await screen.findByRole('button', { name: 'qa.ask' }); click('qa.ask');
  fireEvent.change(screen.getByLabelText('qa.questionTitle'), { target: { value: 'Saved question' } });
  fireEvent.change(screen.getByLabelText('qa.questionBody'), { target: { value: 'Saved body' } });
  click('qa.publish'); await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  click('Resize'); expect(screen.getByLabelText('qa.questionBody')).toBeDisabled();
  expect(screen.getByLabelText('qa.questionBody')).toHaveValue('Saved body');
  await act(async () => { release(); });
  expect(await screen.findByRole('heading', { name: question.title })).toBeVisible();
  expect(screen.queryByLabelText('qa.questionTitle')).not.toBeInTheDocument();
  expect(screen.getByLabelText('qa.yourAnswer')).toHaveValue('');
  expect(ask).toHaveBeenCalledTimes(1); expect(get).toHaveBeenCalledTimes(1); expect(app.resource).toHaveBeenCalledTimes(1);
});

it('does not apply an old write success through the real QA bridge after resize and owner A-B-A', async () => {
  let release!: () => void;
  ask.mockImplementation(() => new Promise(resolve => {
    release = () => { resolve({ id: question.id }); };
  }));
  const app = setup();
  expect(list).not.toHaveBeenCalled(); expect(app.resource).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('tab', { name: 'videos.shared.tabs.qa' }));
  await screen.findByRole('button', { name: 'qa.ask' }); click('qa.ask');
  fireEvent.change(screen.getByLabelText('qa.questionTitle'), { target: { value: 'Old A title' } });
  fireEvent.change(screen.getByLabelText('qa.questionBody'), { target: { value: 'Old A body' } });
  click('qa.publish'); await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  const oldWrite = clients.flatMap(client => client.getMutationCache().getAll()).find(mutation => mutation.state.status === 'pending');
  expect(oldWrite).toBeDefined();
  const mobileInput = screen.getByLabelText('qa.questionBody'); click('Resize');
  expect(screen.getByLabelText('qa.questionBody')).not.toBe(mobileInput);
  expect(screen.getByLabelText('qa.questionBody')).toHaveValue('Old A body');
  expect(screen.getByLabelText('qa.questionBody')).toBeDisabled();
  await app.switchOwner('B');
  expect(screen.queryByLabelText('qa.questionBody')).not.toBeInTheDocument();
  await app.switchOwner('A'); click('qa.ask');
  expect(screen.getByLabelText('qa.questionTitle')).toHaveValue('');
  expect(screen.getByLabelText('qa.questionBody')).toHaveValue('');
  await act(async () => { release(); await waitFor(() => expect(oldWrite!.state.status).toBe('success')); });
  expect(get).not.toHaveBeenCalled(); expect(ask).toHaveBeenCalledTimes(1);
  expect(app.admittedOwners).toEqual(['A', 'B', 'A']);
  expect(screen.queryByText('Old A title')).not.toBeInTheDocument();
  expect(screen.getAllByLabelText('qa.questionBody')).toHaveLength(1);
  expect(screen.getByLabelText('qa.questionBody')).toHaveValue('');
  expect(screen.getByLabelText('qa.questionBody')).toBeEnabled();
});
