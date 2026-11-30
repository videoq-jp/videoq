'use client';
import { cloneElement, createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { ConfirmOptions } from '../components/common/feedback';
import { useCourseOperations } from './CourseOperations';
import { useCourseFeedback } from './CourseFeedback';
import { useSessionAdmission } from './session-admission';
import { loadCourseExit } from './course-exit-loader';
import { useViewerActionsReturnTarget } from '../components/video/viewer-actions-return-target';
import { preparedElement } from './prepared-element';
import type { CourseExitAction } from './course-exit-mutation';
type Props = { subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; listHref: string;
  confirmations: Record<CourseExitAction, ConfirmOptions>; messages: Record<CourseExitAction | 'navigation', string>; children: ReactNode };
type State = { action: CourseExitAction | null; pending: boolean; saved: boolean; error: string | null; navigation: number };
const initial = (): State => ({ action: null, pending: false, saved: false, error: null, navigation: 0 });
type Exit = State & { admitted: boolean; canManage: boolean; blocked: boolean; execute: (action: CourseExitAction, returnTarget?: HTMLButtonElement | null) => Promise<void>; retryNavigation: () => void };
const Context = createContext<Exit | null>(null);
function useExit() { const value = useContext(Context); if (!value) throw new Error('Missing course exit'); return value; }
export function CourseExit(props: Props) { return <CourseExitState key={JSON.stringify([props.subject, props.courseId, props.locale, props.canManage])} {...props} />; }
function CourseExitState(props: Props) {
  const admitted = useSessionAdmission(props.subject), feedback = useCourseFeedback(), navigate = useNavigate();
  const { lock, operation } = useCourseOperations();
  const cancelFeedback = feedback.cancel;
  const [state, setState] = useState(initial);
  const owner = useRef({ active: true, admitted, props });
  const request = useRef<{ controller: AbortController; release: () => void; saved: boolean } | null>(null);
  const navigating = useRef<{ started: boolean } | null>(null);
  useLayoutEffect(() => { owner.current.admitted = admitted; owner.current.props = props; });
  useLayoutEffect(() => {
    const current = owner.current; current.active = true;
    return () => { current.active = false; if (request.current) cancelFeedback(); request.current?.controller.abort(); request.current?.release(); request.current = null; };
  }, [cancelFeedback]);
  const allowed = (action: CourseExitAction) => owner.current.active && owner.current.admitted && (action === 'delete' ? owner.current.props.canManage : !owner.current.props.canManage);
  const execute = async (action: CourseExitAction, returnTarget?: HTMLButtonElement | null) => {
    if (!allowed(action) || request.current) return;
    const release = lock?.acquire(action); if (!release) return;
    const task = { controller: new AbortController(), release, saved: false }; request.current = task;
    let apiStarted = false;
    try {
      if (!await feedback.confirm(owner.current.props.confirmations[action]) || !allowed(action) || task.controller.signal.aborted) return;
      setState(current => ({ ...current, action, pending: true, error: null }));
      const { exitCourse } = await loadCourseExit();
      if (!allowed(action) || task.controller.signal.aborted) return;
      apiStarted = true;
      await exitCourse(props.courseId, action, props.locale, task.controller.signal);
      if (!owner.current.active || task.controller.signal.aborted) return;
      task.saved = true;
      setState(current => ({ ...current, saved: true }));
    } catch (error) {
      if (owner.current.active && !task.controller.signal.aborted) setState(current => ({ ...current, error: apiStarted && error instanceof Error && error.message && error.message !== 'Course update unavailable' ? error.message : owner.current.props.messages[action] }));
    } finally {
      if (!task.saved) {
        release(); if (request.current === task) request.current = null;
        if (owner.current.active && !task.controller.signal.aborted) {
          setState(current => ({ ...current, pending: false }));
          if (owner.current.admitted && returnTarget?.isConnected) returnTarget.focus();
        }
      }
    }
  };
  useEffect(() => {
    if (!state.saved || state.error || !admitted || navigating.current) return;
    const attempt = { started: false }; navigating.current = attempt;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active || !owner.current.active || !owner.current.admitted) return false;
      attempt.started = true;
      return Promise.resolve(navigate(owner.current.props.listHref)).then(() => true);
    }).then(done => {
      if (done && owner.current.active) { request.current?.release(); request.current = null; }
    }, () => {
      if (owner.current.active) setState(current => ({ ...current, pending: false, error: owner.current.props.messages.navigation }));
    }).finally(() => { if (navigating.current === attempt) navigating.current = null; });
    return () => { active = false; if (!attempt.started && navigating.current === attempt) navigating.current = null; };
  }, [state.saved, state.error, state.navigation, admitted, navigate]);
  const retryNavigation = useCallback(() => { if (owner.current.active && owner.current.admitted) setState(current => ({ ...current, pending: true, error: null, navigation: current.navigation + 1 })); }, []);
  return <Context value={{ ...state, admitted, canManage: props.canManage, blocked: operation !== null, execute, retryNavigation }}>{props.children}</Context>;
}
export function CourseExitButton({ action, template, busy }: { action: CourseExitAction; template: ReactNode; busy: ReactNode }) {
  const exit = useExit();
  const returnTarget = useViewerActionsReturnTarget();
  const permitted = action === 'delete' ? exit.canManage : !exit.canManage;
  if (!permitted) return null;
  const pending = exit.pending && exit.action === action;
  return cloneElement(preparedElement<ComponentProps<'button'>>(pending ? busy : template), {
    disabled: !exit.admitted || exit.blocked || exit.saved, 'aria-busy': pending, onClick: () => { void exit.execute(action, returnTarget?.()); },
  });
}
export function CourseExitError({ children }: { children: ReactNode }) { return useExit().error ? children : null; }
export function CourseExitErrorText() { return useExit().error; }
export function CourseExitRetry({ template }: { template: ReactNode }) {
  const exit = useExit(); if (!exit.saved || !exit.error) return null;
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !exit.admitted || exit.pending, onClick: exit.retryNavigation });
}
