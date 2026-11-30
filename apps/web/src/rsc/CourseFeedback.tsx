'use client';
import { Component, cloneElement, createContext, lazy, Suspense, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { ConfirmOptions, FeedbackContextValue, ToastOptions } from '../components/common/feedback';
import { useSessionAdmission } from './session-admission';
import { loadCourseFeedback } from './course-feedback-loader';
import { preparedElement } from './prepared-element';

type Props = { subject: string; courseId: number; locale: 'ja' | 'en'; enabled?: boolean; loading: ReactNode; failure: ReactNode; children: ReactNode };
type Feedback = { confirm: (options: ConfirmOptions) => Promise<boolean>; toast: (options: ToastOptions) => Promise<void>; retry: () => void; cancel: () => void };
const Context = createContext<Feedback | null>(null);
export function useCourseFeedback() { const value = useContext(Context); if (!value) throw new Error('Missing course feedback'); return value; }
class FeedbackFailure extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export function CourseFeedback(props: Props) {
  return <CourseFeedbackState key={JSON.stringify([props.subject, props.courseId, props.locale])} {...props} />;
}
function CourseFeedbackState(props: Props) {
  const admitted = useSessionAdmission(props.subject) && props.enabled !== false;
  const [state, setState] = useState(() => ({ requested: false, generation: 0, Island: lazy(loadCourseFeedback) }));
  const service = useRef<FeedbackContextValue | null>(null);
  const waiters = useRef(new Set<(api: FeedbackContextValue | null) => void>());
  const lifetime = useRef({ active: true, admitted, epoch: 0 });
  const drain = useCallback((api: FeedbackContextValue | null) => {
    for (const resolve of waiters.current) resolve(api);
    waiters.current.clear();
  }, []);
  useLayoutEffect(() => {
    const current = lifetime.current; current.active = true;
    return () => { current.active = false; current.epoch++; service.current = null; drain(null); };
  }, [drain]);
  useLayoutEffect(() => {
    lifetime.current.admitted = admitted;
    if (!admitted) { lifetime.current.epoch++; service.current = null; drain(null); }
  }, [admitted, drain]);
  const register = useCallback((api: FeedbackContextValue | null) => {
    service.current = api;
    if (api && lifetime.current.active && lifetime.current.admitted) drain(api);
  }, [drain]);
  const getService = useCallback(() => {
    if (!lifetime.current.active || !lifetime.current.admitted) return Promise.resolve(null);
    if (service.current) return Promise.resolve(service.current);
    setState(current => ({ ...current, requested: true }));
    return new Promise<FeedbackContextValue | null>(resolve => { waiters.current.add(resolve); });
  }, []);
  const retry = useCallback(() => {
    if (lifetime.current.active && lifetime.current.admitted) setState(current => ({ requested: true, generation: current.generation + 1, Island: lazy(loadCourseFeedback) }));
  }, []);
  const cancel = useCallback(() => {
    lifetime.current.epoch++; service.current = null; drain(null);
    setState(current => ({ requested: false, generation: current.generation + 1, Island: lazy(loadCourseFeedback) }));
  }, [drain]);
  const value = useMemo<Feedback>(() => ({
    confirm: async options => {
      const epoch = lifetime.current.epoch, api = await getService();
      if (!api || !lifetime.current.active || !lifetime.current.admitted || epoch !== lifetime.current.epoch) return false;
      const confirmed = await api.requestConfirmation(options);
      return confirmed && lifetime.current.active && lifetime.current.admitted && epoch === lifetime.current.epoch;
    },
    toast: async options => {
      const epoch = lifetime.current.epoch, api = await getService();
      if (api && lifetime.current.active && lifetime.current.admitted && epoch === lifetime.current.epoch) api.toast(options);
    }, retry, cancel,
  }), [getService, retry, cancel]);
  const Island = state.Island;
  return <Context value={value}>{props.children}{state.requested && admitted && <FeedbackFailure key={state.generation} fallback={props.failure}>
    <Suspense fallback={props.loading}><Island locale={props.locale} register={register} /></Suspense>
  </FeedbackFailure>}</Context>;
}
export function CourseFeedbackRetry({ template }: { template: ReactNode }) {
  const feedback = useCourseFeedback();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: feedback.retry });
}
export function CourseFeedbackCancel({ template }: { template: ReactNode }) {
  const feedback = useCourseFeedback();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: feedback.cancel });
}
