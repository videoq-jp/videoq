import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SessionBoundary } from './SessionBoundary';

const session = (id = 'member', expiresAt = '2099-01-01T00:00:00Z') => Response.json({ user: { id }, session: { expiresAt } });
const replace = vi.fn();
const reload = vi.fn();
const fetchSession = vi.fn<typeof fetch>();
const mount = () => render(<SessionBoundary subject="member" expiresAt="2099-01-01T00:00:00Z" login="/en/login" checkingLabel="Checking" failureLabel="Session unavailable" retryLabel="Retry"><main>Private account content</main></SessionBoundary>);
beforeEach(() => {
  fetchSession.mockReset(); replace.mockReset(); reload.mockReset();
  vi.stubGlobal('fetch', fetchSession);
  vi.stubGlobal('location', { pathname: '/en/', search: '?view=usage', hash: '', replace, reload });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('private server content identity checks', () => {
  it('does not duplicate the initial server read, then hides until focus verification succeeds', async () => {
    let finish!: (response: Response) => void;
    fetchSession.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    mount();
    expect(screen.getByText('Private account content')).toBeVisible();
    expect(fetchSession).not.toHaveBeenCalled();
    fireEvent.blur(window); fireEvent.focus(window);
    expect(screen.getByText('Private account content')).not.toBeVisible();
    await act(async () => { finish(session()); });
    expect(screen.getByText('Private account content')).toBeVisible();
  });

  it('holds old content after an outage and allows an explicit retry', async () => {
    fetchSession.mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(session());
    mount(); fireEvent.blur(window); fireEvent.focus(window);
    await screen.findByText('Session unavailable');
    expect(screen.getByText('Private account content')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => { expect(screen.getByText('Private account content')).toBeVisible(); });
  });

  it('redirects expired sessions without revealing the previous account', async () => {
    fetchSession.mockResolvedValue(session('member', '2000-01-01T00:00:00Z'));
    mount(); fireEvent.blur(window); fireEvent.focus(window);
    await waitFor(() => { expect(replace).toHaveBeenCalledWith('/en/login?next=%2Fen%2F%3Fview%3Dusage'); });
    expect(screen.getByText('Private account content')).not.toBeVisible();
  });

  it('flushes router state after an identity change and ignores a late old check', async () => {
    let finishOld!: (response: Response) => void;
    fetchSession.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; })).mockResolvedValueOnce(session('admin'));
    mount(); fireEvent.blur(window); fireEvent.focus(window);
    fireEvent(window, new StorageEvent('storage', { key: 'better-auth.message' }));
    await waitFor(() => { expect(reload).toHaveBeenCalledTimes(1); });
    await act(async () => { finishOld(session()); });
    expect(screen.getByText('Private account content')).not.toBeVisible();
  });

  it('does not mask a verified focused page for duplicate focus notifications', () => {
    mount(); fireEvent.focus(window); fireEvent.focus(window);
    expect(fetchSession).not.toHaveBeenCalled();
    expect(screen.getByText('Private account content')).toBeVisible();
  });
});
