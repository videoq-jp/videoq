import { act, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import HomePage from '../HomePage';

vi.unmock('react-router');
vi.unmock('@/lib/i18n');
const mode = vi.hoisted(() => ({ onprem: false }));
vi.mock('@/lib/deployment', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/deployment')>(), get isOnprem() { return mode.onprem; },
}));
function Destination() { const location = useLocation(); return <p data-testid="destination">{location.pathname + location.search + location.hash}</p>; }
function setup(path: string) {
  const router = createMemoryRouter([
    { path: '/', element: <HomePage /> }, { path: '/en', element: <HomePage /> },
    { path: '*', element: <Destination /> },
  ], { initialEntries: ['/pricing', path], initialIndex: 1 });
  render(<RouterProvider router={router} />); return router;
}
beforeEach(() => { mode.onprem = false; });
describe('home entry', () => {
  it.each([['/?q=matrix&tags=2&upload=true#results', '/videos?q=matrix&tags=2&upload=true#results'],
    ['/en/?q=matrix&page=2#results', '/en/videos?q=matrix&page=2#results']])('replaces %s with the video home and retains query/hash', async (path, target) => {
    const account = vi.fn(); globalThis.__setTrpcHandler('account.me', account);
    const router = setup(path);
    await waitFor(() => expect(screen.getByTestId('destination')).toHaveTextContent(target));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(account).not.toHaveBeenCalled();
    await act(async () => { await router.navigate(-1); });
    expect(screen.getByTestId('destination')).toHaveTextContent('/pricing');
  });
  it.each([false, true])('keeps the public cloud landing without private queries while pending=%s', pending => {
    globalThis.__setMockAuthSession(null, pending);
    setup('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('landing.title');
    expect(screen.queryByTestId('destination')).not.toBeInTheDocument();
  });
  it.each([['/', '/login'], ['/en/', '/en/login']])('requires localized on-prem sign-in at %s', async (path, target) => {
    mode.onprem = true; globalThis.__setMockAuthSession(null);
    setup(path);
    await waitFor(() => expect(screen.getByTestId('destination')).toHaveTextContent(target));
  });
  it('waits for the on-prem session before choosing a private destination', () => {
    mode.onprem = true; globalThis.__setMockAuthSession(null, true);
    setup('/en/');
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByTestId('destination')).not.toBeInTheDocument();
  });
});
