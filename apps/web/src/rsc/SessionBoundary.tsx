'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

const changingEvent = 'videoq:session-changing';
const checkEvent = 'videoq:session-check';

/** Only identity/expiry enter the browser; account reads and presentation stay Server-owned. */
export function SessionBoundary({ subject, expiresAt, login, checkingLabel, failureLabel, retryLabel, children }: {
  subject: string; expiresAt: string; login: string; checkingLabel: string; failureLabel: string; retryLabel: string; children: ReactNode;
}) {
  const [status, setStatus] = useState<'ready' | 'checking' | 'failed'>('ready');
  const [deadline, setDeadline] = useState({ time: Date.parse(expiresAt) });
  const content = useRef<HTMLDivElement>(null);
  const epoch = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const focused = useRef(false);
  const hide = useCallback(() => {
    // Hide synchronously on tab/page suspension, including the BFCache snapshot.
    if (content.current) content.current.hidden = true;
    setStatus('checking');
  }, []);
  const check = useCallback(async () => {
    hide();
    const version = ++epoch.current;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    try {
      const response = await fetch('/api/auth/get-session', { credentials: 'include', cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
      if (version !== epoch.current || controller.signal.aborted) return;
      if (!response.ok && response.status !== 401 && response.status !== 403) throw new Error('Session unavailable');
      const data: unknown = response.ok ? await response.json() : null;
      if (version !== epoch.current || controller.signal.aborted) return;
      const value = data && typeof data === 'object' && 'user' in data && 'session' in data ? data : null;
      const user = value?.user;
      const session = value?.session;
      const id = user && typeof user === 'object' && 'id' in user && typeof user.id === 'string' ? user.id : null;
      const expiry = session && typeof session === 'object' && 'expiresAt' in session && typeof session.expiresAt === 'string' ? Date.parse(session.expiresAt) : NaN;
      if (!id || !(expiry > Date.now())) {
        location.replace(`${login}?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`);
        return;
      }
      if (id !== subject) { location.reload(); return; }
      setDeadline({ time: expiry });
      if (content.current) content.current.hidden = false;
      setStatus('ready');
    } catch {
      if (version === epoch.current && !controller.signal.aborted) setStatus('failed');
    }
  }, [hide, login, subject]);
  useEffect(() => {
    focused.current = document.hasFocus();
    const suspended = () => { focused.current = false; hide(); };
    const visibility = () => { if (document.hidden) suspended(); else { focused.current = document.hasFocus(); void check(); } };
    const focus = () => {
      if (!document.hidden && !focused.current) { focused.current = true; void check(); }
    };
    const requested = () => { void check(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
    // The pinned Better Auth client publishes session changes through this storage key.
    const storage = (event: StorageEvent) => { if (event.key === 'better-auth.message') void check(); };
    window.addEventListener('focus', focus);
    window.addEventListener('blur', suspended);
    window.addEventListener('pageshow', restored);
    window.addEventListener('pagehide', suspended);
    window.addEventListener('storage', storage);
    window.addEventListener(changingEvent, hide);
    window.addEventListener(checkEvent, requested);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      pending.current?.abort();
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', suspended);
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('pagehide', suspended);
      window.removeEventListener('storage', storage);
      window.removeEventListener(changingEvent, hide);
      window.removeEventListener(checkEvent, requested);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [check, hide]);
  useEffect(() => {
    // Renewing the expiry alarm must not cancel a newer identity check.
    const timer = setTimeout(() => { void check(); }, Math.min(2147483647, Math.max(0, deadline.time - Date.now())));
    return () => { clearTimeout(timer); };
  }, [check, deadline]);
  return <>
    <div ref={content} hidden={status !== 'ready'}>{children}</div>
    {status === 'checking' && <p role="status" className="p-6">{checkingLabel}</p>}
    {status === 'failed' && <div role="alert" className="p-6"><p>{failureLabel}</p><button type="button" onClick={() => { void check(); }}>{retryLabel}</button></div>}
  </>;
}

export function LogoutButton({ login, label, failureLabel }: { login: string; label: string; failureLabel: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const logout = async () => {
    setPending(true); setFailed(false);
    window.dispatchEvent(new Event(changingEvent));
    try {
      const response = await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: '{}', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('Logout unavailable');
      try { localStorage.setItem('better-auth.message', JSON.stringify({ event: 'session', data: { trigger: 'signout' }, timestamp: Date.now() / 1000 })); } catch { /* focus checks still detect the changed session */ }
      location.replace(login);
    } catch {
      setPending(false); setFailed(true);
      window.dispatchEvent(new Event(checkEvent));
    }
  };
  return <span><button type="button" disabled={pending} onClick={() => { void logout(); }}>{label}</button>{failed && <span role="alert">{failureLabel}</span>}</span>;
}
