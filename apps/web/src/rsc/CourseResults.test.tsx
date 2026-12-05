import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider, useLoaderData, Outlet, useLocation } from 'react-router';
import { LibraryHistory } from './LibraryHistory';
import { CourseResults } from './CourseResults';
import { shouldRevalidate } from './course-page-route';
vi.unmock('react-router');
let intersect!: IntersectionObserverCallback;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const row = (id: number, name: string) => ({ id, content: <li>{name}</li> });
function setup(history = false) {
  vi.stubGlobal('IntersectionObserver', class { constructor(callback: IntersectionObserverCallback) { intersect = callback; } observe() {} disconnect() {} });
  const state = { revision: 1, subject: 'member', hasNext: true, unavailable: false, fail: false };
  const frame = () => ({ ...state });
  const reply = (request: Request, captured = { ...state }) => {
    const url = new URL(request.url), page = Number(url.searchParams.get('page'));
    return { append: captured.fail ? { ok: false as const, base: url.searchParams.get('_append'), page } : {
      ok: true as const, base: url.searchParams.get('_append'), page, subject: captured.subject, hasNext: page < 3,
      owned: [row(page, `Owner page ${page} ${captured.subject} r${captured.revision}`)], joined: [row(page * 10, `Joined page ${page} ${captured.subject} r${captured.revision}`)],
    } };
  };
  let respond = (request: Request): ReturnType<typeof reply> | Promise<ReturnType<typeof reply>> => reply(request);
  const pageLoader = vi.fn(({ request }: { request: Request }) => respond(request));
  function Frame() {
    const data = useLoaderData<typeof state>();
    const location = useLocation();
    return <CourseResults subject={data.subject} snapshot={`snapshot-${data.revision}`} action={`${location.pathname}/_page`} locale="en"
      first={{ owned: data.unavailable ? [] : [row(1, `First ${data.subject} r${data.revision}`)], joined: [] }} hasNext={data.hasNext} unavailable={data.unavailable}
      list={<ul />} joinedHeading={<h2>Joined</h2>} empty={<p>Empty</p>} failure={<p role="alert">Unavailable</p>} retry={<button>Retry</button>} loadingLabel="Loading more" resultsLabel="Courses" />;
  }
  const routes = [{ id: 'frame', path: '/courses', loader: frame, element: <Frame /> }, { path: '/courses/_page', loader: pageLoader, shouldRevalidate }, { path: '/en/courses', loader: frame, element: <Frame /> }, { path: '/en/courses/_page', loader: pageLoader, shouldRevalidate }, { path: '/elsewhere', element: <p>Another screen</p> }];
  function Owner() { const data = useLoaderData<{ subject: string }>(); return <LibraryHistory subject={data.subject}><Outlet /></LibraryHistory>; }
  const router = createMemoryRouter(history ? [{ id: 'owner', loader: () => ({ subject: state.subject }), shouldRevalidate: () => true, element: <Owner />, children: routes }] : routes, {
    initialEntries: ['/courses'], hydrationData: { loaderData: { frame: frame(), ...(history ? { owner: { subject: state.subject } } : {}) } },
  });
  render(<RouterProvider router={router} />);
  return { router, state, pageLoader, reply, respond: (handler: typeof respond) => { respond = handler; } };
}
function next() { act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)); }
describe('prepared course page integration', () => {
  it('restores focus after first-page recovery and keeps it on retry after another failure', async () => {
    const app = setup();
    app.state.unavailable = true; app.state.revision = 2;
    await act(async () => { await app.router.revalidate(); });
    let retry = screen.getByRole('button', { name: 'Retry' });
    retry.focus();
    app.state.unavailable = false;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Courses' })).toHaveFocus());
    app.state.fail = true; next();
    retry = await screen.findByRole('button', { name: 'Retry' }); retry.focus(); fireEvent.click(retry);
    await waitFor(() => expect(retry).not.toBeDisabled());
    expect(screen.getByRole('alert')).toBeVisible();
    expect(retry).toHaveFocus();
  });
  it.each([false, true])('restores focus after a retry unless the user moved elsewhere: %s', async moved => {
    const app = setup(); app.state.fail = true; next();
    const retry = await screen.findByRole('button', { name: 'Retry' });
    let finish!: () => void;
    app.state.fail = false;
    app.respond(request => new Promise(resolve => { finish = () => resolve(app.reply(request)); }));
    retry.focus(); fireEvent.click(retry);
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    const outside = document.createElement('button'); outside.textContent = 'Outside'; document.body.append(outside);
    try {
      if (moved) outside.focus();
      await act(async () => { finish(); });
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument());
      expect(moved ? outside : screen.getByRole('region', { name: 'Courses' })).toHaveFocus();
    } finally { outside.remove(); }
  });
  it('appends owned and joined rows to their separate lists and stops at the end', async () => {
    const app = setup(); next();
    expect(await screen.findByText('Owner page 2 member r1')).toBeVisible();
    expect(screen.getByText('Joined page 2 member r1').closest('section')).toHaveClass('mt-10');
    expect(screen.getByText('First member r1')).toBeVisible();
    next(); expect(await screen.findByText('Owner page 3 member r1')).toBeVisible();
    next(); expect(app.pageLoader).toHaveBeenCalledTimes(2);
    expect(app.router.state.location.pathname).toBe('/courses');
  });
  it('keeps prior rows after a failed append, prevents automatic extension and retries that page', async () => {
    const app = setup(); app.state.fail = true; next();
    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
    expect(screen.getByText('First member r1')).toBeVisible();
    next(); expect(app.pageLoader).toHaveBeenCalledTimes(1);
    app.state.fail = false; fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Owner page 2 member r1')).toBeVisible();
    expect(app.pageLoader.mock.calls.map(([{ request }]) => new URL(request.url).searchParams.get('page'))).toEqual(['2', '2']);
  });
  it('refreshes the loaded range once and retains rows while a refresh is pending', async () => {
    const app = setup(); next(); await screen.findByText('Owner page 2 member r1');
    let finish!: () => void;
    app.respond(request => { const captured = { ...app.state }; return new Promise(resolve => { finish = () => resolve(app.reply(request, captured)); }); });
    app.state.revision = 2;
    let refreshed!: Promise<void>;
    act(() => { refreshed = app.router.revalidate(); });
    await waitFor(() => expect(app.pageLoader).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Owner page 2 member r1')).toBeVisible();
    await act(async () => { finish(); await refreshed; });
    expect(screen.getByText('First member r2')).toBeVisible();
    expect(await screen.findByText('Owner page 2 member r2')).toBeVisible();
    expect(screen.queryByText('Owner page 2 member r1')).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(2);
  });
  it('abandons page revalidation when navigating to another screen', async () => {
    const app = setup(); next(); await screen.findByText('Owner page 2 member r1');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    expect(screen.getByText('Another screen')).toBeVisible();
    expect(app.pageLoader).toHaveBeenCalledTimes(1);
  });
  it('discards the previous owner rows on a committed owner change', async () => {
    const app = setup(); next(); await screen.findByText('Owner page 2 member r1');
    app.state.subject = 'admin'; app.state.revision = 2;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('First admin r2')).toBeVisible();
    expect(screen.queryByText('Owner page 2 member r1')).not.toBeInTheDocument();
    expect(screen.queryByText('Owner page 2 admin r2')).not.toBeInTheDocument();
  });
  it('keeps same-owner rows on an initial-page outage and clears continuation after a fresh end', async () => {
    const app = setup(); next(); await screen.findByText('Owner page 2 member r1');
    app.state.unavailable = true; app.state.revision = 2;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('First member r1')).toBeVisible(); expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.queryByText('Empty')).not.toBeInTheDocument();
    app.state.unavailable = false; app.state.hasNext = false; app.state.revision = 3;
    await act(async () => { await app.router.revalidate(); });
    expect(screen.getByText('First member r3')).toBeVisible();
    expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('course history across route unmounts', () => {
  it('restores both kinds of rows while refreshing the saved range once after back navigation', async () => {
    const app = setup(true); next(); await screen.findByText('Owner page 2 member r1');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    let finish!: () => void;
    app.state.revision = 2;
    app.respond(request => { const captured = { ...app.state }; return new Promise(resolve => { finish = () => resolve(app.reply(request, captured)); }); });
    await act(async () => { await app.router.navigate(-1); });
    expect(screen.getByText('First member r2')).toBeVisible();
    expect(screen.getByText('Owner page 2 member r1')).toBeVisible();
    expect(screen.getByText('Joined page 2 member r1')).toBeVisible();
    await waitFor(() => expect(app.pageLoader).toHaveBeenCalledTimes(2));
    await act(async () => { finish(); });
    expect(await screen.findByText('Owner page 2 member r2')).toBeVisible();
    expect(screen.queryByText('Owner page 2 member r1')).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(2);
  });
  it('does not remember an unaccepted pending page or reveal its late reply', async () => {
    const app = setup(true); let finish!: () => void;
    app.respond(request => { const captured = { ...app.state }; return new Promise(resolve => { finish = () => resolve(app.reply(request, captured)); }); });
    next(); await waitFor(() => expect(finish).toBeTypeOf('function'));
    const progress = await screen.findByRole('progressbar', { name: 'Loading more' });
    expect(progress.closest('[role="status"]')).not.toBeNull();
    expect(progress).not.toHaveAttribute('aria-valuenow');
    expect(progress.querySelector('[data-indicator="static"]')).toHaveAttribute('aria-hidden', 'true');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    expect(screen.queryByRole('progressbar', { name: 'Loading more' })).not.toBeInTheDocument();
    await act(async () => { await app.router.navigate(-1); });
    expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
    await act(async () => { finish(); });
    expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(1);
  });
  it('keeps restored rows after a failed refresh and retries the same page', async () => {
    const app = setup(true); next(); await screen.findByText('Owner page 2 member r1');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    app.state.fail = true; app.state.revision = 2;
    await act(async () => { await app.router.navigate(-1); });
    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
    expect(screen.getByText('Owner page 2 member r1')).toBeVisible();
    next(); expect(app.pageLoader).toHaveBeenCalledTimes(2);
    app.state.fail = false; fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Owner page 2 member r2')).toBeVisible();
    expect(app.pageLoader).toHaveBeenCalledTimes(3);
  });
  it('clears saved continuation when the fresh first page has no more results', async () => {
    const app = setup(true); next(); await screen.findByText('Owner page 2 member r1');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    app.state.hasNext = false; app.state.revision = 2;
    await act(async () => { await app.router.navigate(-1); });
    expect(screen.getByText('First member r2')).toBeVisible();
    expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(1);
    await act(async () => { await app.router.navigate('/elsewhere'); });
    app.state.hasNext = true;
    await act(async () => { await app.router.navigate(-1); });
    expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(1);
  });
  it('does not restore a saved range in another locale', async () => {
    const app = setup(true); next(); await screen.findByText('Owner page 2 member r1');
    await act(async () => { await app.router.navigate('/en/courses'); });
    expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(1);
  });
  it('discards saved rows when the verified owner changes and changes back', async () => {
    const app = setup(true); next(); await screen.findByText('Owner page 2 member r1');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    app.state.subject = 'another';
    await act(async () => { await app.router.revalidate(); });
    app.state.subject = 'member';
    await act(async () => { await app.router.navigate('/courses'); });
    expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
    expect(app.pageLoader).toHaveBeenCalledTimes(1);
  });
  it('restores every accepted page and refreshes each exactly once', async () => {
    const app = setup(true); next(); await screen.findByText('Owner page 2 member r1');
    next(); await screen.findByText('Owner page 3 member r1');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    app.state.revision = 2; const pending: (() => void)[] = [];
    app.respond(request => { const captured = { ...app.state }; return new Promise(resolve => { pending.push(() => resolve(app.reply(request, captured))); }); });
    await act(async () => { await app.router.navigate(-1); });
    expect(screen.getByText('Owner page 2 member r1')).toBeVisible();
    expect(screen.getByText('Owner page 3 member r1')).toBeVisible();
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => { pending.forEach(finish => finish()); });
    expect(await screen.findByText('Owner page 3 member r2')).toBeVisible();
    expect(screen.getByText('Owner page 2 member r2')).toBeVisible();
    expect(app.pageLoader).toHaveBeenCalledTimes(4);
  });
  it('does not restore expired rows', async () => {
    const app = setup(true); next(); await screen.findByText('Owner page 2 member r1');
    await act(async () => { await app.router.navigate('/elsewhere'); });
    const now = Date.now(); vi.spyOn(Date, 'now').mockReturnValue(now + 5 * 60 * 1000 + 1);
    try {
      await act(async () => { await app.router.navigate('/courses'); });
      expect(screen.queryByText(/Owner page 2/)).not.toBeInTheDocument();
      expect(app.pageLoader).toHaveBeenCalledTimes(1);
    } finally { vi.restoreAllMocks(); }
  });
});
