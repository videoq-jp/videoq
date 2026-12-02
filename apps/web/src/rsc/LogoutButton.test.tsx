import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LogoutButton, SessionBoundary } from './SessionBoundary';

const replace = vi.fn();
const refresh = vi.fn<() => Promise<void>>();
const send = vi.fn<typeof fetch>();
const view = (snapshot = 'initial') => <SessionBoundary subject="member" expiresAt="2099-01-01T00:00:00Z" snapshot={snapshot} login="/en/login"
  checkingLabel="Checking" failureLabel="Unavailable" retryLabel="Retry" refresh={refresh}>
  <p>Private data</p><LogoutButton login="/en/login" label="Log out" failureLabel="Logout failed" />
</SessionBoundary>;
beforeEach(() => {
  replace.mockReset(); refresh.mockReset().mockResolvedValue(); send.mockReset();
  vi.stubGlobal('fetch', send); vi.stubGlobal('location', { replace });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { cleanup(); localStorage.removeItem('better-auth.message'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('server page logout', () => {
  it('hides personal data before the POST completes, broadcasts success and replaces the document', async () => {
    let finish!: (value: Response) => void;
    send.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(view()); fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(screen.getByText('Private data')).not.toBeVisible();
    expect(screen.getByRole('button', { name: 'Log out', hidden: true })).toBeDisabled();
    expect(send).toHaveBeenCalledWith('/api/auth/sign-out', expect.objectContaining({ method: 'POST', credentials: 'include', body: '{}' }));
    await act(async () => { finish(Response.json({ success: true })); });
    expect(JSON.parse(localStorage.getItem('better-auth.message')!).data.trigger).toBe('signout');
    expect(replace).toHaveBeenCalledWith('/en/login');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('rechecks the server after rejection, then offers another logout attempt', async () => {
    send.mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json({ success: true }));
    const root = render(view()); fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => { expect(refresh).toHaveBeenCalledTimes(1); });
    expect(screen.getByText('Private data')).not.toBeVisible();
    root.rerender(view('verified-again'));
    expect(screen.getByText('Private data')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Logout failed');
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => { expect(replace).toHaveBeenCalledWith('/en/login'); });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('still leaves the document when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    send.mockResolvedValue(Response.json({ success: true }));
    render(view()); fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => { expect(replace).toHaveBeenCalledWith('/en/login'); });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
