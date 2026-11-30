import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SessionBoundary } from './SessionBoundary';
import { useSessionAdmission } from './session-admission';

const replace = vi.fn();
const reload = vi.fn();
const refresh = vi.fn<() => Promise<void>>();
const props = { subject: 'member' as string | null, expiresAt: '2099-01-01T00:00:00Z', snapshot: 'initial', login: '/en/login',
  checkingLabel: 'Checking', failureLabel: 'Session unavailable', retryLabel: 'Retry', refresh };
const view = (overrides: Partial<typeof props> = {}, text = 'Private account content') => <SessionBoundary {...props} {...overrides}><main>{text}</main></SessionBoundary>;
beforeEach(() => {
  refresh.mockReset().mockResolvedValue(); replace.mockReset(); reload.mockReset();
  vi.stubGlobal('location', { pathname: '/en/', search: '?view=usage', hash: '', replace, reload });
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('persistent root identity and freshness', () => {

  it('gates private controllers by verified owner, visibility and committed freshness', async () => {
    function Control({ subject = 'member' }: { subject?: string }) {
      const ready = useSessionAdmission(subject);
      return <button disabled={!ready}>Playback control</button>;
    }
    const page = (overrides: Partial<typeof props> = {}, subject = 'member') => <SessionBoundary {...props} {...overrides}><Control subject={subject} /></SessionBoundary>;
    const hidden = vi.spyOn(document, 'hidden', 'get');
    const root = render(page());
    expect(screen.getByRole('button', { name: 'Playback control' })).toBeEnabled();
    fireEvent.blur(window);
    expect(screen.getByText('Playback control')).toBeDisabled();
    fireEvent.focus(window);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText('Playback control')).toBeDisabled();
    root.rerender(page({ snapshot: 'fresh' }));
    expect(screen.getByText('Playback control')).toBeEnabled();
    hidden.mockReturnValue(true); fireEvent(document, new Event('visibilitychange'));
    root.rerender(page({ snapshot: 'hidden-refresh' }));
    expect(screen.getByText('Playback control')).toBeDisabled();
    hidden.mockReturnValue(false); fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByText('Playback control')).toBeDisabled();
    root.rerender(page({ snapshot: 'visible-refresh' }));
    expect(screen.getByText('Playback control')).toBeEnabled();
    root.rerender(page({ snapshot: 'other-content' }, 'another-owner'));
    expect(screen.getByText('Playback control')).toBeDisabled();
    root.rerender(page({ snapshot: 'expired', expiresAt: '2000-01-01T00:00:00Z' }));
    expect(screen.getByText('Playback control')).toBeDisabled();
  });

  it('uses the initial server read and keeps old data hidden until a new snapshot commits', async () => {
    const root = render(view());
    expect(screen.getByText('Private account content')).toBeVisible();
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.blur(window); fireEvent.focus(window);
    expect(screen.getByText('Private account content')).not.toBeVisible();
    await act(async () => { await Promise.resolve(); });
    expect(refresh).toHaveBeenCalledTimes(1);
    // Resolving revalidate without a committed server read does not authorize display.
    expect(screen.getByText('Private account content')).not.toBeVisible();
    root.rerender(view({ snapshot: 'fresh' }, 'Updated counts and profile'));
    expect(screen.getByText('Updated counts and profile')).toBeVisible();
  });

  it('holds old content after an outage and retries through the server', async () => {
    refresh.mockRejectedValueOnce(new Error('Unavailable'));
    const root = render(view()); fireEvent.blur(window); fireEvent.focus(window);
    await screen.findByText('Session unavailable');
    expect(screen.getByText('Private account content')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => { expect(refresh).toHaveBeenCalledTimes(2); });
    root.rerender(view({ snapshot: 'retry' }));
    expect(screen.getByText('Private account content')).toBeVisible();
  });

  it('does not reset the document owner when private route children change', () => {
    const root = render(view());
    root.rerender(view({ subject: 'admin', snapshot: 'other-route' }, 'Admin content'));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Admin content')).not.toBeVisible();
  });

  it('retains ownership across public pages and cached old private content', () => {
    const root = render(view());
    root.rerender(view({ subject: null, snapshot: 'login' }, 'Public login'));
    expect(screen.getByText('Public login')).toBeVisible();
    root.rerender(view({ subject: 'admin', snapshot: 'private' }, 'Other account'));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Other account')).not.toBeVisible();
  });

  it('redirects an expired server snapshot before revealing content', () => {
    render(view({ expiresAt: '2000-01-01T00:00:00Z' }));
    expect(replace).toHaveBeenCalledWith('/en/login?next=%2Fen%2F%3Fview%3Dusage');
    expect(screen.getByText('Private account content')).not.toBeVisible();
  });

  it('hides page snapshots and revalidates after BFCache restoration or cross-tab auth changes', async () => {
    const root = render(view());
    fireEvent(window, new PageTransitionEvent('pagehide', { persisted: true }));
    expect(screen.getByText('Private account content')).not.toBeVisible();
    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));
    await waitFor(() => { expect(refresh).toHaveBeenCalledTimes(1); });
    root.rerender(view({ snapshot: 'restored' }));
    expect(screen.getByText('Private account content')).toBeVisible();
    fireEvent(window, new StorageEvent('storage', { key: 'better-auth.message' }));
    expect(screen.getByText('Private account content')).not.toBeVisible();
    await waitFor(() => { expect(refresh).toHaveBeenCalledTimes(2); });
  });

  it('ignores repeated visibility notifications that do not change visibility', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get');
    const root = render(view());
    fireEvent(document, new Event('visibilitychange')); fireEvent(document, new Event('visibilitychange'));
    expect(refresh).not.toHaveBeenCalled(); expect(screen.getByText('Private account content')).toBeVisible();
    hidden.mockReturnValue(true); fireEvent(document, new Event('visibilitychange')); fireEvent(document, new Event('visibilitychange'));
    expect(screen.getByText('Private account content')).not.toBeVisible(); expect(refresh).not.toHaveBeenCalled();
    hidden.mockReturnValue(false); fireEvent(document, new Event('visibilitychange')); fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Private account content')).not.toBeVisible();
    root.rerender(view({ snapshot: 'new-visible-read' })); expect(screen.getByText('Private account content')).toBeVisible();
    fireEvent(document, new Event('visibilitychange')); expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does not mask a verified focused page for duplicate focus notifications', () => {
    render(view()); fireEvent.focus(window); fireEvent.focus(window);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByText('Private account content')).toBeVisible();
  });

  it('ignores an old refresh failure while a newer check and snapshot take ownership', async () => {
    let failOld!: (error: Error) => void;
    refresh.mockImplementationOnce(() => new Promise((_, reject) => { failOld = reject; }));
    const root = render(view());
    fireEvent.blur(window); fireEvent.focus(window);
    fireEvent(window, new StorageEvent('storage', { key: 'better-auth.message' }));
    await waitFor(() => { expect(refresh).toHaveBeenCalledTimes(2); });
    root.rerender(view({ snapshot: 'newer' }, 'Fresh server result'));
    await act(async () => { failOld(new Error('Old request failed late')); });
    expect(screen.getByText('Fresh server result')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not reveal private content when an older refresh settles during a new check', async () => {
    let finishOld!: () => void;
    refresh.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    render(view());
    fireEvent.blur(window); fireEvent.focus(window);
    fireEvent(window, new StorageEvent('storage', { key: 'better-auth.message' }));
    await act(async () => { finishOld(); });
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Private account content')).not.toBeVisible();
  });

  it('does not hide public content for an unsuccessful transitional logout', () => {
    render(view({ subject: null }));
    fireEvent(window, new Event('videoq:session-changing'));
    fireEvent(window, new Event('videoq:session-check'));
    expect(screen.getByText('Private account content')).toBeVisible();
    expect(refresh).not.toHaveBeenCalled();
  });


  it('offers a retry when the server refresh never completes', async () => {
    vi.useFakeTimers();
    refresh.mockImplementation(() => new Promise(() => {}));
    render(view()); fireEvent.blur(window); fireEvent.focus(window);
    await act(async () => { await vi.advanceTimersByTimeAsync(15001); });
    expect(screen.getByRole('alert')).toHaveTextContent('Session unavailable');
    expect(screen.getByText('Private account content')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('keeps a hidden tab concealed even when fresh data arrives', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get');
    const root = render(view());
    hidden.mockReturnValue(true); fireEvent(document, new Event('visibilitychange'));
    root.rerender(view({ snapshot: 'while-hidden' }));
    expect(screen.getByText('Private account content')).not.toBeVisible();
    hidden.mockReturnValue(false); fireEvent(document, new Event('visibilitychange'));
    root.rerender(view({ snapshot: 'visible-again' }));
    expect(screen.getByText('Private account content')).toBeVisible();
  });

});
