import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLoaderData, Outlet } from 'react-router';
import { LibraryHistory } from './LibraryHistory';
import { LibraryResults } from './LibraryResults';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
import { libraryParameters, librarySearch } from '../lib/video-library-parameters';
import { shouldRevalidate } from './video-library-page-route';
vi.unmock('react-router');
const snapshot = '10000000-0000-4000-8000-000000000001';
let intersect!: IntersectionObserverCallback;
function mount({ subject = 'member', failed = false } = {}) {
  vi.stubGlobal('IntersectionObserver', class { constructor(callback: IntersectionObserverCallback) { intersect = callback; } observe() {} disconnect() {} });
  const loader = vi.fn(({ request }: { request: Request }) => {
    const url = new URL(request.url);
    return { title: 'Library', append: failed ? { ok: false, base: url.searchParams.get('_append') } : {
      ok: true, base: url.searchParams.get('_append'), subject, page: Number(url.searchParams.get('page')), filter: '?tags=2', hasNext: false, items: <li>Second page</li>,
    } };
  });
  const router = createMemoryRouter([{ path: '/videos/_page', loader }, { path: '/videos', element: <LibraryResults action="/videos/_page" filter="?tags=2" subject="member" snapshot={snapshot} firstPage={1} hasNext loadingLabel="Loading more" failureLabel="Unavailable" retryLabel="Retry"><ul><li>First page</li></ul></LibraryResults> }], { initialEntries: ['/videos?tags=2'], hydrationData: { loaderData: { '0': {} } } });
  render(<RouterProvider router={router} />);
  return loader;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('server rendered infinite list', () => {
  it('appends the next server page and stops observing at the end without changing the URL', async () => {
    const loader = mount();
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(await screen.findByText('Second page')).toBeVisible();
    expect(screen.getByText('First page')).toBeVisible();
    expect(loader).toHaveBeenCalledTimes(1);
    const url = new URL(loader.mock.calls[0][0].request.url);
    expect(url.searchParams.get('page')).toBe('2'); expect(url.searchParams.get('tags')).toBe('2');
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(loader).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
  it('rejects another account’s response before inserting rows and requests a root session check', async () => {
    const check = vi.fn(); window.addEventListener(SESSION_CHECK_EVENT, check);
    try {
      mount({ subject: 'different-member' });
      act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
      await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
      expect(screen.queryByText('Second page')).not.toBeInTheDocument();
      expect(screen.getByText('First page')).toBeVisible();
    } finally { window.removeEventListener(SESSION_CHECK_EVENT, check); }
  });
  it('retains loaded rows after a next-page failure and retries only on request', async () => {
    const loader = mount({ failed: true });
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
    expect(screen.getByText('First page')).toBeVisible();
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(loader).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  });
});

type FrameState = { revision: number; subject: string; hasNext: boolean; lastPage: number };
function refreshingLibrary(history = false) {
  vi.stubGlobal('IntersectionObserver', class { constructor(callback: IntersectionObserverCallback) { intersect = callback; } observe() {} disconnect() {} });
  const frame: FrameState = { revision: 1, subject: 'member', hasNext: true, lastPage: 3 };
  const reply = (request: Request, captured: FrameState) => {
    const url = new URL(request.url), page = Number(url.searchParams.get('page'));
    return { append: { ok: true, base: url.searchParams.get('_append'), subject: captured.subject,
      page, filter: url.searchParams.has('tags') ? `?tags=${url.searchParams.get('tags')}` : '', hasNext: page < captured.lastPage,
      items: page <= captured.lastPage ? <li>Page {page} {captured.subject} r{captured.revision}</li> : null,
    } };
  };
  type Reply = ReturnType<typeof reply> | { append: { ok: false; base: string | null } };
  let respond: (request: Request, captured: FrameState) => Reply | Promise<Reply> = reply;
  const pageLoader = vi.fn(({ request }: { request: Request }) => respond(request, { ...frame }));
  const frameData = (request: Request) => ({ ...frame, snapshot: snapshot.slice(0, -1) + frame.revision, filter: librarySearch(libraryParameters(new URL(request.url).searchParams), { page: 1, upload: false }) });
  function Frame() {
    const data = useLoaderData<ReturnType<typeof frameData>>();
    return <LibraryResults action="/videos/_page" filter={data.filter} subject={data.subject} snapshot={data.snapshot} firstPage={1} hasNext={data.hasNext} loadingLabel="Loading more" failureLabel="Unavailable" retryLabel="Retry"><ul><li>First {data.subject} r{data.revision}</li></ul></LibraryResults>;
  }
  const routes = [
    { id: 'page', path: '/videos/_page', loader: pageLoader, shouldRevalidate },
    { id: 'library', path: '/videos', loader: ({ request }: { request: Request }) => frameData(request), element: <Frame /> },
    { path: '/elsewhere', element: <p>Another screen</p> },
  ];
  function Owner() { const data = useLoaderData<{ subject: string }>(); return <LibraryHistory subject={data.subject}><Outlet /></LibraryHistory>; }
  const router = createMemoryRouter(history ? [{ id: 'owner', loader: () => ({ subject: frame.subject }), shouldRevalidate: () => true, element: <Owner />, children: routes }] : routes,
    { initialEntries: ['/videos?tags=2'], hydrationData: { loaderData: { owner: { subject: frame.subject }, library: frameData(new Request('https://web.test/videos?tags=2')) } } });
  render(<RouterProvider router={router} />);
  return { router, frame, pageLoader, reply, respond: (handler: typeof respond) => { respond = handler; } };
}
async function nextPage(text: string) {
  act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
  await screen.findByText(text);
}

describe('loaded library pages during root revalidation', () => {
  it('keeps the loaded range and refreshes every active page exactly once', async () => {
    const app = refreshingLibrary();
    await nextPage('Page 2 member r1'); await nextPage('Page 3 member r1');
    app.frame.revision = 2;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('First member r2')).toBeVisible();
    expect(screen.getByText('Page 2 member r2')).toBeVisible();
    expect(screen.getByText('Page 3 member r2')).toBeVisible();
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(app.pageLoader.mock.calls.map(([{ request }]) => new URL(request.url).searchParams.get('page'))).toEqual(['2', '3', '2', '3']);
  });
  it('retains the old page while its same-owner refresh is pending and replaces it on completion', async () => {
    const app = refreshingLibrary(); await nextPage('Page 2 member r1');
    let release!: () => void;
    app.respond((request, captured) => new Promise(resolve => { release = () => resolve(app.reply(request, captured)); }));
    app.frame.revision = 2;
    let refreshed!: Promise<void>;
    act(() => { refreshed = app.router.revalidate(); });
    await waitFor(() => expect(app.pageLoader).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Page 2 member r1')).toBeVisible();
    await act(async () => { release(); await refreshed; });
    expect(screen.getByText('Page 2 member r2')).toBeVisible();
    expect(app.pageLoader).toHaveBeenCalledTimes(2);
  });
  it('ignores a complete old response delivered after a newer refresh', async () => {
    const app = refreshingLibrary(); await nextPage('Page 2 member r1');
    let release!: () => void; let oldSignal!: AbortSignal;
    app.respond((request, captured) => captured.revision === 2 ? new Promise(resolve => { oldSignal = request.signal; release = () => resolve(app.reply(request, captured)); }) : app.reply(request, captured));
    app.frame.revision = 2;
    act(() => { void app.router.revalidate(); });
    await waitFor(() => expect(app.pageLoader).toHaveBeenCalledTimes(2));
    app.frame.revision = 3;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('Page 2 member r3')).toBeVisible();
    expect(oldSignal.aborted).toBe(true);
    await act(async () => { release(); await Promise.resolve(); });
    expect(screen.getByText('Page 2 member r3')).toBeVisible();
    expect(screen.queryByText('Page 2 member r2')).not.toBeInTheDocument();
  });
  it('supersedes an initial page request that was still pending when the root refreshed', async () => {
    const app = refreshingLibrary();
    let release!: () => void; let oldSignal!: AbortSignal;
    app.respond((request, captured) => captured.revision === 1 ? new Promise(resolve => { oldSignal = request.signal; release = () => resolve(app.reply(request, captured)); }) : app.reply(request, captured));
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    await waitFor(() => expect(app.pageLoader).toHaveBeenCalledTimes(1));
    const progress = await screen.findByRole('progressbar', { name: 'Loading more' });
    expect(progress.closest('[role="status"]')).not.toBeNull();
    expect(progress).not.toHaveAttribute('aria-valuenow');
    expect(progress.querySelector('[data-indicator="static"]')).toHaveAttribute('aria-hidden', 'true');
    app.frame.revision = 2;
    let refreshed!: Promise<void>;
    act(() => { refreshed = app.router.revalidate(); });
    try {
      await waitFor(() => expect(app.pageLoader).toHaveBeenCalledTimes(2));
      await act(async () => { await refreshed; });
      expect(screen.getByText('Page 2 member r2')).toBeVisible();
      expect(oldSignal.aborted).toBe(true);
    } finally { await act(async () => { release(); await Promise.resolve(); }); }
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
  });
  it('keeps same-owner rows after a refresh error, blocks automatic extension and retries the failed page', async () => {
    const app = refreshingLibrary(); await nextPage('Page 2 member r1');
    app.frame.revision = 2;
    app.respond(request => ({ append: { ok: false, base: new URL(request.url).searchParams.get('_append') } }));
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('Page 2 member r1')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Unavailable');
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(app.pageLoader).toHaveBeenCalledTimes(2);
    app.respond(app.reply);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Page 2 member r2')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(3);
  });
  it('drops cached rows when the owner or search conditions change', async () => {
    const app = refreshingLibrary(); await nextPage('Page 2 member r1');
    app.frame.subject = 'admin'; app.frame.revision = 2;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('First admin r2')).toBeVisible();
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    await nextPage('Page 2 admin r2');
    const beforeFilterChange = app.pageLoader.mock.calls.length;
    await act(async () => { await app.router.navigate('/videos?tags=3'); });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(app.pageLoader).toHaveBeenCalledTimes(beforeFilterChange);
    await nextPage('Page 2 admin r2');
    expect(new URL(app.pageLoader.mock.calls.at(-1)![0].request.url).searchParams.get('tags')).toBe('3');
  });
  it('refreshes retained pages when equivalent URL spellings still use the same cache identity', async () => {
    const app = refreshingLibrary(); await nextPage('Page 2 member r1');
    app.frame.revision = 2;
    await act(async () => { await app.router.navigate('/videos/?tags=02&ordering=uploaded_at_desc&status=all&upload=true'); });
    expect(screen.getByText('Page 2 member r2')).toBeVisible();
    expect(app.pageLoader).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
  it('trims pages beyond the new end after deletion and stops loading more', async () => {
    const app = refreshingLibrary();
    await nextPage('Page 2 member r1'); await nextPage('Page 3 member r1');
    app.frame.lastPage = 2; app.frame.revision = 2;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('Page 2 member r2')).toBeVisible();
    expect(screen.queryByText('Page 3 member r1')).not.toBeInTheDocument();
    const calls = app.pageLoader.mock.calls.length;
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(app.pageLoader).toHaveBeenCalledTimes(calls);
  });
  it('clears the appended range when the fresh first page has no successor', async () => {
    const app = refreshingLibrary(); await nextPage('Page 2 member r1');
    app.frame.hasNext = false; app.frame.revision = 2;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('First member r2')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('library history across route unmounts', () => {
  it('shows owned cached rows on back navigation and refreshes each loaded page once', async () => {
    const h = refreshingLibrary(true);
    await nextPage('Page 2 member r1'); await nextPage('Page 3 member r1');
    await act(async () => { await h.router.navigate('/elsewhere'); });
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    h.frame.revision = 2;
    const pending: (() => void)[] = [];
    h.respond((request, captured) => new Promise(resolve => { pending.push(() => resolve(h.reply(request, captured))); }));
    await act(async () => { await h.router.navigate(-1); });
    expect(screen.getByText('Page 2 member r1')).toBeVisible();
    expect(screen.getByText('Page 3 member r1')).toBeVisible();
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => { pending.forEach(finish => finish()); });
    expect(await screen.findByText('Page 2 member r2')).toBeVisible();
    expect(screen.getByText('Page 3 member r2')).toBeVisible();
    expect(h.pageLoader).toHaveBeenCalledTimes(4);
  });

  it('keeps filters separate and restores a previously visited filter', async () => {
    const h = refreshingLibrary(true);
    await nextPage('Page 2 member r1');
    await act(async () => { await h.router.navigate('/videos?tags=3'); });
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    let finish!: () => void;
    h.frame.revision = 2;
    h.respond((request, captured) => new Promise(resolve => { finish = () => resolve(h.reply(request, captured)); }));
    await act(async () => { await h.router.navigate('/videos?tags=2'); });
    expect(screen.getByText('Page 2 member r1')).toBeVisible();
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    await act(async () => { finish(); });
    expect(await screen.findByText('Page 2 member r2')).toBeVisible();
    expect(h.pageLoader).toHaveBeenCalledTimes(2);
  });

  it('discards history on an owner change, including switching back to that owner', async () => {
    const h = refreshingLibrary(true);
    await nextPage('Page 2 member r1');
    await act(async () => { await h.router.navigate('/elsewhere'); });
    h.frame.subject = 'other';
    await act(async () => { await h.router.navigate(-1); });
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    await act(async () => { await h.router.navigate('/elsewhere'); });
    h.frame.subject = 'member';
    await act(async () => { await h.router.navigate(-1); });
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    expect(h.pageLoader).toHaveBeenCalledTimes(1);
  });

  it('expires rows five minutes after leaving the view', async () => {
    const h = refreshingLibrary(true);
    await nextPage('Page 2 member r1');
    await act(async () => { await h.router.navigate('/elsewhere'); });
    const later = Date.now() + 5 * 60 * 1000 + 1;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    await act(async () => { await h.router.navigate(-1); });
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    expect(h.pageLoader).toHaveBeenCalledTimes(1);
  });

  it('does not remember an unaccepted pending page or reveal its late reply', async () => {
    const h = refreshingLibrary(true);
    let finish!: () => void;
    h.respond((request, captured) => new Promise(resolve => { finish = () => resolve(h.reply(request, captured)); }));
    act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    await act(async () => { await h.router.navigate('/elsewhere'); });
    await act(async () => { await h.router.navigate(-1); });
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    await act(async () => { finish(); });
    expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
    expect(h.pageLoader).toHaveBeenCalledTimes(1);
  });
});

it('forgets cached pages when a fresh first page has no continuation', async () => {
  const h = refreshingLibrary(true);
  await nextPage('Page 2 member r1');
  await act(async () => { await h.router.navigate('/elsewhere'); });
  h.frame.hasNext = false;
  await act(async () => { await h.router.navigate(-1); });
  expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
  await act(async () => { await h.router.navigate('/elsewhere'); });
  h.frame.hasNext = true;
  await act(async () => { await h.router.navigate(-1); });
  expect(screen.queryByText('Page 2 member r1')).not.toBeInTheDocument();
  expect(h.pageLoader).toHaveBeenCalledTimes(1);
});

it('does not revive rows cleared by a fresh first page while staying on the route', async () => {
  const h = refreshingLibrary(true);
  await nextPage('Page 2 member r1');
  h.frame.hasNext = false;
  await act(async () => { await h.router.revalidate(); });
  expect(screen.queryByText(/^Page 2/)).not.toBeInTheDocument();
  h.frame.hasNext = true; h.frame.revision = 2;
  let finish!: () => void;
  h.respond((request, captured) => new Promise(resolve => { finish = () => resolve(h.reply(request, captured)); }));
  await act(async () => { await h.router.revalidate(); });
  act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(screen.queryByText(/^Page 2/)).not.toBeInTheDocument();
  await act(async () => { finish(); });
  expect(await screen.findByText('Page 2 member r2')).toBeVisible();
});

it('forgets truncated pages before a later append and ignores their old held reply', async () => {
  const h = refreshingLibrary(true);
  await nextPage('Page 2 member r1'); await nextPage('Page 3 member r1');
  h.frame.revision = 2;
  h.respond(request => ({ append: { ok: false, base: new URL(request.url).searchParams.get('_append') } }));
  await act(async () => { await h.router.revalidate(); });
  const retries = await screen.findAllByRole('button', { name: 'Retry' });
  expect(retries).toHaveLength(2);
  let old!: () => void;
  h.frame.revision = 3;
  h.respond((request, captured) => Number(new URL(request.url).searchParams.get('page')) === 3
    ? new Promise(resolve => { old = () => resolve(h.reply(request, captured)); }) : h.reply(request, captured));
  fireEvent.click(retries[1]);
  await waitFor(() => expect(old).toBeTypeOf('function'));
  h.frame.revision = 4; h.frame.lastPage = 2;
  fireEvent.click(retries[0]);
  await waitFor(() => expect(screen.queryByText('Page 3 member r1')).not.toBeInTheDocument());
  await act(async () => { old(); });
  expect(screen.queryByText('Page 3 member r3')).not.toBeInTheDocument();
  h.frame.revision = 5; h.frame.lastPage = 3;
  let finish!: () => void;
  h.respond((request, captured) => Number(new URL(request.url).searchParams.get('page')) === 3
    ? new Promise(resolve => { finish = () => resolve(h.reply(request, captured)); }) : h.reply(request, captured));
  await act(async () => { await h.router.revalidate(); });
  await screen.findByText('Page 2 member r5');
  act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  expect(screen.queryByText(/^Page 3/)).not.toBeInTheDocument();
  await act(async () => { finish(); });
  expect(await screen.findByText('Page 3 member r5')).toBeVisible();
});
