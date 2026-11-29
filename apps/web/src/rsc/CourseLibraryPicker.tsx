'use client';
import { Component, cloneElement, createContext, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useRevalidator } from 'react-router';
import { useSessionAdmission } from './session-admission';
import { loadCourseLibraryPicker } from './course-library-picker-loader';
import { preparedElement } from './prepared-element';
import { notifySession, SESSION_CHECK_EVENT } from '../lib/session-events';

type Props = { subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; loading: ReactNode; failure: ReactNode; children: ReactNode };
type Picker = { open: boolean; admitted: boolean; activate: (trigger: HTMLButtonElement) => void; close: () => void; retry: () => void };
const Context = createContext<Picker | null>(null);
export function useCourseLibraryPicker() { return useContext(Context); }
function usePicker() { const picker = useCourseLibraryPicker(); if (!picker) throw new Error('Missing course library picker'); return picker; }
class PickerFailure extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export function CourseLibraryPicker(props: Props) {
  return <CourseLibraryPickerState key={JSON.stringify([props.subject, props.courseId, props.locale])} {...props} />;
}
function CourseLibraryPickerState(props: Props) {
  const admitted = useSessionAdmission(props.subject) && props.canManage;
  const { revalidate } = useRevalidator();
  const [state, setState] = useState(() => ({ requested: false, open: false, generation: 0, Island: lazy(loadCourseLibraryPicker) }));
  const owner = useRef({ active: true, admitted, dirty: false });
  const trigger = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => { const current = owner.current; current.active = true; return () => { current.active = false; current.dirty = false; }; }, []);
  useLayoutEffect(() => {
    owner.current.admitted = admitted;
    if (admitted && owner.current.dirty) { owner.current.dirty = false; void revalidate(); }
  }, [admitted, revalidate]);
  const close = useCallback(() => {
    if (!owner.current.active) return;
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
    if (owner.current.active && owner.current.admitted) setState(current => ({ ...current, generation: current.generation + 1, Island: lazy(loadCourseLibraryPicker) }));
  }, []);
  const activate = (button: HTMLButtonElement) => {
    if (!owner.current.active || !owner.current.admitted || state.open) return;
    trigger.current = button; restoreFocus.current = false;
    notifySession(SESSION_CHECK_EVENT);
    setState(current => ({ ...current, requested: true, open: true }));
  };
  const Island = state.Island;
  return <Context value={{ open: state.open && props.canManage, admitted, activate, close, retry }}>{props.children}
    {state.requested && props.canManage && <PickerFailure key={state.generation} fallback={state.open && admitted ? props.failure : null}>
      <Suspense fallback={state.open && admitted ? props.loading : null}><Island subject={props.subject} courseId={props.courseId} locale={props.locale}
        open={state.open} admitted={admitted} loading={props.loading} failure={props.failure} onClose={close} onSaved={saved} /></Suspense>
    </PickerFailure>}
  </Context>;
}
export function CourseLibraryPickerButton({ template, disabled = false }: { template: ReactNode; disabled?: boolean }) {
  const picker = usePicker();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: disabled || !picker.admitted,
    onClick: event => { if (!disabled) picker.activate(event.currentTarget); },
  });
}
export function CourseLibraryPickerRetry({ template }: { template: ReactNode }) {
  const picker = usePicker();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { disabled: !picker.admitted, onClick: picker.retry });
}
export function CourseLibraryPickerCancel({ template }: { template: ReactNode }) {
  const picker = usePicker();
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { onClick: picker.close });
}
