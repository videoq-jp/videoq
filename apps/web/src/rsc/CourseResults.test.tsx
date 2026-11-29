import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider, useLoaderData } from 'react-router';
import { CourseResults } from './CourseResults';
import { shouldRevalidate } from './course-page-route';
vi.unmock('react-router');
let intersect!: IntersectionObserverCallback;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const row = (id: number, name: string) => ({ id, content: <li>{name}</li> });
function setup() {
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
    return <CourseResults subject={data.subject} snapshot={`snapshot-${data.revision}`} action="/courses/_page" locale="en"
      first={{ owned: data.unavailable ? [] : [row(1, `First ${data.subject} r${data.revision}`)], joined: [] }} hasNext={data.hasNext} unavailable={data.unavailable}
      list={<ul />} joinedHeading={<h2>Joined</h2>} empty={<p>Empty</p>} failure={<p role="alert">Unavailable</p>} retry={<button>Retry</button>} loadingLabel="Loading more" />;
  }
  const router = createMemoryRouter([{ id: 'frame', path: '/courses', loader: frame, element: <Frame /> }, { path: '/courses/_page', loader: pageLoader, shouldRevalidate }, { path: '/elsewhere', element: <p>Another screen</p> }], {
    initialEntries: ['/courses'], hydrationData: { loaderData: { frame: frame() } },
  });
  render(<RouterProvider router={router} />);
  return { router, state, pageLoader, reply, respond: (handler: typeof respond) => { respond = handler; } };
}
function next() { act(() => intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)); }
describe('prepared course page integration', () => {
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
