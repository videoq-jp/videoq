'use client';
import { Component, cloneElement, createContext, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useRevalidator } from 'react-router';
import { useSessionAdmission } from './session-admission';
import { loadCourseLibraryPicker } from './course-library-picker-loader';
import { loadCourseDashboard } from './course-dashboard-loader';
import { loadCourseParticipants } from './course-participants-loader';
import { loadCourseShare } from './course-share-loader';
import { loadCourseEditor } from './course-editor-loader';
import { useCourseOperations } from './CourseOperations';
import { useViewerActionsReturnTarget } from '../components/video/viewer-actions-return-target';
import { preparedElement } from './prepared-element';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';

export type CourseDialogKind = 'library' | 'edit' | 'share' | 'participants' | 'dashboard';
export type CourseDialogProps = { kind: CourseDialogKind; subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; loading: ReactNode; failure: ReactNode; children: ReactNode };
type DialogController = { kind: CourseDialogKind; blocked: boolean; open: boolean; admitted: boolean; activate: (trigger: HTMLButtonElement) => void; close: () => void; retry: () => void };
const Context = createContext<{ scope: string; active: CourseDialogKind; dialogs: Partial<Record<CourseDialogKind, DialogController>> } | null>(null);
export function useCourseDialog(kind?: CourseDialogKind) { const context = useContext(Context); return context ? context.dialogs[kind ?? context.active] ?? null : null; }
function useDialogController(kind?: CourseDialogKind) { const dialog = useCourseDialog(kind); if (!dialog) throw new Error('Missing course dialog'); return dialog; }
class DialogFailure extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export function CourseDialog(props: CourseDialogProps) {
  return <CourseDialogState key={JSON.stringify([props.subject, props.courseId, props.locale, props.kind, props.canManage])} {...props} />;
}
function CourseDialogState(props: CourseDialogProps) {
  const parent = useContext(Context), scope = JSON.stringify([props.subject, props.courseId, props.locale, props.canManage]);
  const admitted = useSessionAdmission(props.subject) && props.canManage;
  const { revalidate } = useRevalidator();
  const { lock, operation } = useCourseOperations();
  const release = useRef<(() => void) | null>(null);
  const loader = props.kind === 'dashboard' ? loadCourseDashboard : props.kind === 'participants' ? loadCourseParticipants : props.kind === 'share' ? loadCourseShare : props.kind === 'edit' ? loadCourseEditor : loadCourseLibraryPicker;
  const [state, setState] = useState(() => ({ requested: false, open: false, generation: 0, Island: lazy(loader) }));
  const owner = useRef({ active: true, admitted, dirty: false });
  const trigger = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => { const current = owner.current; current.active = true; return () => { current.active = false; current.dirty = false; release.current?.(); release.current = null; }; }, []);
  useLayoutEffect(() => {
    owner.current.admitted = admitted;
    if (admitted && owner.current.dirty) { owner.current.dirty = false; void revalidate(); }
  }, [admitted, revalidate]);
  const close = useCallback(() => {
    if (!owner.current.active) return;
    release.current?.(); release.current = null;
    setState(current => ({ ...current, open: false }));
    restoreFocus.current = true;
  }, []);
  useEffect(() => {
    // The original native dialog closes in its child effect before focus returns.
    if (!state.open && admitted && restoreFocus.current) {
      restoreFocus.current = false;
      if (owner.current.active && trigger.current?.isConnected) trigger.current.focus();
    }
  }, [state.open, admitted]);
  const saved = useCallback(async () => {
    if (!owner.current.active) return;
    if (!owner.current.admitted) { owner.current.dirty = true; return; }
    await revalidate();
  }, [revalidate]);
  const retry = useCallback(() => {
    if (owner.current.active && owner.current.admitted) setState(current => ({ ...current, generation: current.generation + 1, Island: lazy(loader) }));
  }, [loader]);
  const activate = (button: HTMLButtonElement) => {
    if (!owner.current.active || !owner.current.admitted || state.open) return;
    const lease = lock?.acquire(props.kind);
    if (lock && !lease) return;
    release.current = lease ?? null;
    trigger.current = button; restoreFocus.current = false;
    notifySession(SESSION_CHECK_EVENT);
    setState(current => ({ ...current, requested: true, open: true }));
  };
  const Island = state.Island;
  return <Context value={{ scope, active: props.kind, dialogs: { ...(parent?.scope === scope ? parent.dialogs : {}), [props.kind]: { kind: props.kind, blocked: operation !== null, open: state.open && props.canManage, admitted, activate, close, retry } } }}>{props.children}
    {state.requested && props.canManage && <DialogFailure key={state.generation} fallback={state.open && admitted ? props.failure : null}>
      <Suspense fallback={state.open && admitted ? props.loading : null}><Island subject={props.subject} courseId={props.courseId} locale={props.locale}
        open={state.open} admitted={admitted} loading={props.loading} failure={props.failure} onClose={close} onSaved={saved} /></Suspense>
    </DialogFailure>}
  </Context>;
}
export function CourseDialogButton({ template, disabled = false, kind }: { template: ReactNode; disabled?: boolean; kind?: CourseDialogKind }) {
  const picker = useDialogController(kind);
  const returnTarget = useViewerActionsReturnTarget();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: disabled || !picker.admitted || picker.blocked,
    onClick: event => { if (!disabled) picker.activate(returnTarget?.() ?? event.currentTarget); },
  });
}
export function CourseDialogRetry({ template }: { template: ReactNode }) {
  const picker = useDialogController();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !picker.admitted, onClick: picker.retry });
}
export function CourseDialogCancel({ template }: { template: ReactNode }) {
  const picker = useDialogController();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: picker.close });
}
