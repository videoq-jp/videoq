import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { LibraryResults } from './LibraryResults';
import { SESSION_CHECK_EVENT } from '../lib/session-events';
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
