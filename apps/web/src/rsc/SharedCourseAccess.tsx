'use client';
import { cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import { useFetcher } from 'react-router';
import { useSharedCourseAdmission, useSharedCoursePause } from './shared-course-admission';
import { SharedInteractionAdmission, type SharedInteractionScope } from './shared-interaction-admission';
import { courseSelectionToken } from './course-selection-token';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';
import { preparedElement } from './prepared-element';
import type { loader } from './shared-course-access-route';
import { SharedQaPresentation } from './SharedQaPresentation';
import { currentAccessAttempt, sharedAccessDecision, type AccessAttempt } from './shared-access-decision';

type Props = SharedInteractionScope & { snapshot: string; action: string; loading: ReactNode; failure: ReactNode; retry: ReactNode;
  onIdentityMismatch?: () => void; children: ReactNode };
type Attempt = AccessAttempt;
type State = { enabled: boolean; attempt: Attempt | null; verified: boolean; failed: boolean; blockedIdentity: boolean; seen?: unknown };
function accessExpired(expiresAt: string | null) { return expiresAt !== null && !(Date.parse(expiresAt) > Date.now()); }
export function SharedCourseAccess(props: Props) {
  return <ScopedAccess key={JSON.stringify([props.slug, props.courseId, props.locale, props.subject, props.action])} {...props} />;
}
function ScopedAccess(props: Props) {
  const { onIdentityMismatch } = props;
  const admitted = useSharedCourseAdmission(props.slug, props.courseId, props.locale), subscribePause = useSharedCoursePause();
  const { load, reset, data } = useFetcher<typeof loader>();
  const [base] = useState(props.snapshot);
  const [lifetime] = useState(() => ({}));
  const [state, setState] = useState<State>({ enabled: admitted, attempt: null, verified: false, failed: false, blockedIdentity: false });
  if (state.enabled !== admitted) setState({ ...state, enabled: admitted, failed: false,
    attempt: !admitted && state.attempt ? { ...state.attempt, expired: true } : state.attempt });
  const response = data?.access, attempt = state.attempt;
  const expiresAt = response?.ok && response.subject !== null ? response.expiresAt ?? '' : null;
  const subscribeExpiry = useCallback((changed: () => void) => {
    if (expiresAt === null || !Number.isFinite(Date.parse(expiresAt))) return () => {};
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = Date.parse(expiresAt) - Date.now();
      timer = setTimeout(() => { changed(); if (remaining > 2147483647) schedule(); }, Math.min(2147483647, Math.max(0, remaining)));
    };
    schedule(); return () => { clearTimeout(timer); };
  }, [expiresAt]);
  const expired = useSyncExternalStore(subscribeExpiry, () => accessExpired(expiresAt), () => false);
  const { belongs, matches, accepted } = sharedAccessDecision(props, base, lifetime, attempt, admitted, response, expired, state.blockedIdentity);
  if (belongs && response?.ok && (response.subject !== props.subject || expired) && !state.blockedIdentity) {
    setState({ ...state, blockedIdentity: true });
  }
  if (accepted && state.seen !== response) setState({ ...state, seen: response, verified: true, failed: false });
  const failed = state.failed || state.blockedIdentity || (belongs && (!response?.ok || !matches || expired));
  const active = useRef(true), allowed = useRef(admitted), current = useRef<Attempt | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previous = useRef({ enabled: false, snapshot: props.snapshot });
  const pause = useCallback(() => {
    if (!allowed.current && !current.current) return;
    allowed.current = false; current.current = null; clearTimeout(timer.current); reset();
    setState(state => ({ ...state, attempt: state.attempt ? { ...state.attempt, expired: true } : null }));
  }, [reset]);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; current.current = null; clearTimeout(timer.current); reset(); };
  }, [reset, lifetime]);
  useLayoutEffect(() => subscribePause?.(pause), [subscribePause, pause]);
  const begin = useCallback(() => {
    if (!active.current || !allowed.current) return;
    const next = { token: courseSelectionToken(), snapshot: props.snapshot, expired: false, lifetime };
    current.current = next; clearTimeout(timer.current);
    setState(state => ({ ...state, attempt: { ...next }, failed: false, blockedIdentity: false }));
    const fail = () => {
      if (active.current && currentAccessAttempt(lifetime, next, allowed.current) && current.current === next) {
        clearTimeout(timer.current); next.expired = true; reset();
        setState(state => ({ ...state, attempt: { ...next }, failed: true }));
      }
    };
    timer.current = setTimeout(fail, 15000);
    void Promise.resolve().then(() => {
      if (active.current && currentAccessAttempt(lifetime, next, allowed.current) && current.current === next) {
        return load(`${props.action}?_view=${encodeURIComponent(base)}&_request=${next.token}`);
      }
    }).catch(fail);
  }, [load, reset, props.action, props.snapshot, base, lifetime]);
  useLayoutEffect(() => {
    const before = previous.current; previous.current = { enabled: admitted, snapshot: props.snapshot }; allowed.current = admitted;
    if (!admitted) { if (before.enabled) pause(); }
    else if (!state.blockedIdentity && (!before.enabled || before.snapshot !== props.snapshot || !state.attempt)) begin();
  }, [admitted, props.snapshot, state.attempt, state.blockedIdentity, begin, pause]);
  useLayoutEffect(() => { if (belongs) clearTimeout(timer.current); }, [belongs]);
  const notified = useRef<string | null>(null);
  useEffect(() => {
    if (!active.current || !belongs || !response || !currentAccessAttempt(lifetime, attempt, allowed.current) || notified.current === response.request) return;
    const mismatch = response.ok && (!matches || expired);
    if (mismatch || (!response.ok && response.status !== 503)) {
      notified.current = response.request;
      if (response.ok && (response.subject !== props.subject || expired)) onIdentityMismatch?.();
      notifySession(SESSION_CHECK_EVENT);
    }
  }, [belongs, response, matches, expired, props.subject, onIdentityMismatch, lifetime, attempt]);
  return <SharedInteractionAdmission value={{ slug: props.slug, courseId: props.courseId, locale: props.locale, subject: props.subject, ready: accepted }}>
    <div hidden={!accepted} inert={!accepted ? true : undefined} style={{ display: accepted ? 'contents' : 'none' }}>{state.verified ? props.children : null}</div>
    {!accepted && <SharedQaPresentation>{failed ? <>{props.failure}<AccessRetry template={props.retry} retry={begin} /></> : props.loading}</SharedQaPresentation>}
  </SharedInteractionAdmission>;
}
function AccessRetry({ template, retry }: { template: ReactNode; retry: () => void }) {
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: retry });
}
