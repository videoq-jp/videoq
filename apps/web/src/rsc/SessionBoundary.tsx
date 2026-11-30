'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { LibraryHistory } from './LibraryHistory';
import { SessionAdmission } from './session-admission';

function expired(expiresAt: string | null) { return !(Date.parse(expiresAt ?? '') > Date.now()); }

import { SESSION_CHANGING_EVENT as changingEvent, SESSION_CHECK_EVENT as checkEvent, notifySession } from '../lib/session-events';

/** Persists in the root: route changes cannot reset the document's account owner. */
export function SessionBoundary({ subject, expiresAt, snapshot, login, checkingLabel, failureLabel, retryLabel, refresh, children }: {
  subject: string | null; expiresAt: string | null; snapshot: string; login: string;
  checkingLabel: string; failureLabel: string; retryLabel: string; refresh: () => Promise<void>; children: ReactNode;
}) {
  const [owner] = useState(subject);
  const [state, setState] = useState<{ snapshot: string; status: 'ready' | 'checking' | 'failed' }>({ snapshot, status: 'ready' });
  // Fresh loader data and the new Outlet commit together. Derive readiness from
  // that snapshot, never from completion of a previous revalidation promise.
  if (state.snapshot !== snapshot) setState({ snapshot, status: 'ready' });
  const status = state.snapshot === snapshot ? state.status : 'ready';
  const content = useRef<HTMLDivElement>(null);
  const epoch = useRef(0);
  const focused = useRef(false);
  const hide = useCallback(() => {
    if (content.current) content.current.hidden = true;
    setState(current => ({ ...current, status: 'checking' }));
  }, []);
  const subscribeVisibility = useCallback((changed: () => void) => {
    let hidden = document.hidden;
    const invalidateVisibility = () => {
      const nextHidden = document.hidden;
      if (hidden === nextHidden) return;
      hidden = nextHidden;
      // Invalidate before notifying the external-store subscriber. A fresh
      // snapshot received while hidden cannot admit controls on visibility alone.
      if (subject !== null) hide();
      changed();
    };
    document.addEventListener('visibilitychange', invalidateVisibility);
    return () => document.removeEventListener('visibilitychange', invalidateVisibility);
  }, [hide, subject]);
  const unavailable = useSyncExternalStore(subscribeVisibility, () => document.hidden || expired(expiresAt), () => expired(expiresAt));
  const ready = subject === null || (status === 'ready' && owner === subject && !unavailable);
  const check = useCallback(async () => {
    if (subject === null) return;
    hide();
    const version = ++epoch.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The root and current Server Components re-read the same request-scoped
      // session. Only a committed new snapshot can reveal the content below.
      await Promise.race([refresh(), new Promise<never>((_, reject) => {
        timer = setTimeout(() => { reject(new Error('Refresh timed out')); }, 15000);
      })]);
    } catch {
      if (version === epoch.current) setState(current => ({ ...current, status: 'failed' }));
    } finally { clearTimeout(timer); }
  }, [hide, refresh, subject]);

  const invalidate = useCallback(() => { epoch.current++; }, []);
  useLayoutEffect(() => {
    invalidate();
    if (subject !== null && owner !== subject) {
      if (content.current) content.current.hidden = true;
      location.reload(); return;
    }
    if (subject !== null && !(Date.parse(expiresAt ?? '') > Date.now())) {
      if (content.current) content.current.hidden = true;
      location.replace(`${login}?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`); return;
    }
    if (subject !== null && document.hidden) { if (content.current) content.current.hidden = true; return; }
    // Root loader snapshot changes only after a new server read, including
    // revalidation. Promise completion alone cannot reveal stale children.
    if (content.current) content.current.hidden = false;
  }, [subject, expiresAt, snapshot, login, owner, invalidate]);

  useEffect(() => {
    focused.current = document.hasFocus();
    const suspended = () => { focused.current = false; if (subject !== null) hide(); };
    let hidden = document.hidden;
    const visibility = () => {
      const nextHidden = document.hidden;
      if (hidden === nextHidden) return;
      hidden = nextHidden;
      if (hidden) suspended(); else { focused.current = document.hasFocus(); void check(); }
    };
    const focus = () => { if (!document.hidden && !focused.current) { focused.current = true; void check(); } };
    const requested = () => { void check(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
    const storage = (event: StorageEvent) => { if (event.key === 'better-auth.message') void check(); };
    window.addEventListener('focus', focus);
    window.addEventListener('blur', suspended);
    window.addEventListener('pageshow', restored);
    window.addEventListener('pagehide', suspended);
    window.addEventListener('storage', storage);
    window.addEventListener(changingEvent, suspended);
    window.addEventListener(checkEvent, requested);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      invalidate();
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', suspended);
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('pagehide', suspended);
      window.removeEventListener('storage', storage);
      window.removeEventListener(changingEvent, suspended);
      window.removeEventListener(checkEvent, requested);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [check, hide, subject, invalidate]);
  useEffect(() => {
    if (subject === null) return;
    const timer = setTimeout(() => { void check(); }, Math.min(2147483647, Math.max(0, Date.parse(expiresAt ?? '') - Date.now())));
    return () => { clearTimeout(timer); };
  }, [check, expiresAt, subject]);
  return <>
    <div ref={content} hidden={!ready}><SessionAdmission value={{ subject, ready }}><LibraryHistory subject={subject}>{children}</LibraryHistory></SessionAdmission></div>
    {status === 'checking' && <p role="status" className="p-6">{checkingLabel}</p>}
    {status === 'failed' && <div role="alert" className="p-6"><p>{failureLabel}</p><button type="button" onClick={() => { void check(); }}>{retryLabel}</button></div>}
  </>;
}

export function LogoutButton({ login, label, failureLabel, className }: { login: string; label: string; failureLabel: string; className?: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const logout = async () => {
    setPending(true); setFailed(false);
    notifySession(changingEvent);
    try {
      const response = await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: '{}', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('Logout unavailable');
      try { localStorage.setItem('better-auth.message', JSON.stringify({ event: 'session', data: { trigger: 'signout' }, timestamp: Date.now() / 1000 })); } catch { /* focus checks still detect the changed session */ }
      location.replace(login);
    } catch {
      setPending(false); setFailed(true);
      notifySession(checkEvent);
    }
  };
  return <span><button type="button" className={className} disabled={pending} onClick={() => { void logout(); }}>{label}</button>{failed && <span role="alert">{failureLabel}</span>}</span>;
}
