'use client';
import { cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { useRevalidator } from 'react-router';
import { SESSION_CHANGING_EVENT, SESSION_CHECK_EVENT } from '../lib/session-events';
import { preparedElement } from './prepared-element';
import { SharedCourseAdmission, type SharedCourseScope } from './shared-course-admission';
export { useSharedCourseAdmission } from './shared-course-admission';

type Props = SharedCourseScope & { snapshot: string; checking: ReactNode; failure: ReactNode; retry: ReactNode; children: ReactNode };
export function SharedCourseBoundary(props: Props) {
  return <SharedCourseState key={JSON.stringify([props.slug, props.courseId, props.locale])} {...props} />;
}
function SharedCourseState(props: Props) {
  const { revalidate } = useRevalidator();
  const [state, setState] = useState<{ snapshot: string; status: 'ready' | 'checking' | 'failed' }>({ snapshot: props.snapshot, status: 'ready' });
  if (state.snapshot !== props.snapshot) setState({ snapshot: props.snapshot, status: 'ready' });
  const status = sharedViewStatus(state, props.snapshot);
  const content = useRef<HTMLDivElement>(null), epoch = useRef({ value: 0 }), active = useRef(true), focused = useRef(false);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const pauses = useRef(new Set<() => void>());
  const subscribePause = useCallback((pause: () => void) => { pauses.current.add(pause); return () => { pauses.current.delete(pause); }; }, []);
  const hide = useCallback(() => {
    if (content.current) content.current.hidden = true;
    for (const pause of pauses.current) pause();
    setState(current => ({ ...current, status: 'checking' }));
  }, []);
  const subscribeVisibility = useCallback((changed: () => void) => {
    let hidden = document.hidden;
    const visibility = () => {
      if (hidden === document.hidden) return;
      hidden = document.hidden; hide(); changed();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [hide]);
  const hidden = useSyncExternalStore(subscribeVisibility, () => document.hidden, () => false);
  const ready = status === 'ready' && !hidden;
  const check = useCallback(async () => {
    if (!active.current) return;
    hide(); const version = ++epoch.current.value;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([revalidate(), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Shared view refresh timed out')), 15000);
        timers.current.add(timer);
      })]);
    } catch {
      if (active.current && version === epoch.current.value) setState(current => ({ ...current, status: 'failed' }));
    } finally {
      if (timer !== undefined) { clearTimeout(timer); timers.current.delete(timer); }
    }
  }, [hide, revalidate]);
  useLayoutEffect(() => {
    active.current = true;
    const pending = timers.current, generation = epoch.current;
    return () => { active.current = false; generation.value++; for (const timer of pending) clearTimeout(timer); pending.clear(); };
  }, []);
  useLayoutEffect(() => {
    epoch.current.value++;
    // Only new Server view props can reveal the retained subtree. Resolving an
    // older revalidation promise cannot re-admit a revoked/stale shared view.
    if (content.current) content.current.hidden = document.hidden;
  }, [props.snapshot]);
  useEffect(() => {
    focused.current = document.hasFocus();
    let resuming: Promise<void> | undefined;
    // One BFCache return can emit visibilitychange, pageshow and focus. Starting
    // another Router revalidation aborts the Flight already rendering that return.
    const resume = () => {
      if (resuming) return;
      const pending = check(); resuming = pending;
      void pending.finally(() => { if (resuming === pending) resuming = undefined; });
    };
    const suspend = () => { resuming = undefined; focused.current = false; hide(); };
    const focus = () => { if (!document.hidden && !focused.current) { focused.current = true; resume(); } };
    let hidden = document.hidden;
    const visibility = () => {
      if (hidden === document.hidden) return;
      hidden = document.hidden;
      if (hidden) suspend(); else { focused.current = document.hasFocus(); resume(); }
    };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) resume(); };
    const storage = (event: StorageEvent) => { if (event.key === 'better-auth.message') void check(); };
    const requested = () => { void check(); };
    window.addEventListener('blur', suspend); window.addEventListener('focus', focus);
    window.addEventListener('pagehide', suspend); window.addEventListener('pageshow', restored);
    window.addEventListener('storage', storage);
    window.addEventListener(SESSION_CHANGING_EVENT, suspend); window.addEventListener(SESSION_CHECK_EVENT, requested);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', suspend); window.removeEventListener('focus', focus);
      window.removeEventListener('pagehide', suspend); window.removeEventListener('pageshow', restored);
      window.removeEventListener('storage', storage);
      window.removeEventListener(SESSION_CHANGING_EVENT, suspend); window.removeEventListener(SESSION_CHECK_EVENT, requested);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [check, hide]);
  return <>
    <div ref={content} hidden={!ready}><SharedCourseAdmission value={{ slug: props.slug, courseId: props.courseId, locale: props.locale, ready, subscribePause }}>{props.children}</SharedCourseAdmission></div>
    {status === 'checking' && props.checking}
    {status === 'failed' && <>{props.failure}<SharedBoundaryRetry template={props.retry} onRetry={check} /></>}
  </>;
}
function SharedBoundaryRetry({ template, onRetry }: { template: ReactNode; onRetry: () => Promise<void> }) {
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: () => { void onRetry(); } });
}

/** Promise completion cannot change this status; only a new server snapshot can. */
export function sharedViewStatus(state: { snapshot: string; status: 'ready' | 'checking' | 'failed' }, snapshot: string) {
  return state.snapshot === snapshot ? state.status : 'ready';
}
