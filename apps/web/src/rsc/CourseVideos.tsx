'use client';
import { cloneElement, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useRevalidator } from 'react-router';
import { useCourseSelection } from './PreparedCourseSelection';
import { useCourseViewer } from './CourseViewer';
import { useCourseFeedback } from './CourseFeedback';
import { useCourseOperations } from './CourseOperations';
import { CourseLibraryPickerButton, useCourseLibraryPicker } from './CourseLibraryPicker';
import { useCourseVideoMembership } from './useCourseVideoMembership';
import { courseDragRegistry, type CourseDragBinding } from './course-drag-contract';
import { deferredCourseDrag, type DeferredCourseDragState } from './deferred-course-drag';
import { COURSE_DRAG_INSTRUCTIONS } from './course-drag-instructions';
import { preparedElement } from './prepared-element';

type Props = {
  subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; blocked?: boolean;
  rows: { id: number; content: ReactNode }[]; list: ReactNode; empty: ReactNode;
  rowClasses: { idle: string; selected: string; dragging: string; selectedDragging: string };
  messages: { confirmRemove: string; removeError: string; reorderError: string };
  children: ReactNode;
};
type Videos = ReturnType<typeof useVideosState>;
const VideosContext = createContext<Videos | null>(null);
const RowContext = createContext<number | null>(null);
function useVideos() { const state = useContext(VideosContext); if (!state) throw new Error('Missing course videos'); return state; }
function useRow() { const id = useContext(RowContext); if (id === null) throw new Error('Missing course video row'); return id; }
export function CourseVideos(props: Props) {
  return <CourseVideosState key={JSON.stringify([props.subject, props.courseId, props.locale])} {...props} />;
}
function useVideosState(props: Props) {
  const selection = useCourseSelection(), viewer = useCourseViewer(), feedback = useCourseFeedback();
  const { revalidate } = useRevalidator();
  const picker = useCourseLibraryPicker();
  const { lock, operation } = useCourseOperations();
  const blocked = !!props.blocked || !!picker?.open;
  const membership = useCourseVideoMembership({ ...props, operations: lock, ids: props.rows.map(row => row.id), enabled: selection.enabled,
    blocked, reorderEnabled: !viewer.isMobile, confirmRemove: () => feedback.confirm({ title: props.messages.confirmRemove, variant: 'danger' }),
    refresh: revalidate, onRemoved: selection.clear,
    onFailure: failure => { void feedback.toast({ message: failure.kind === 'remove' ? props.messages.removeError : props.messages.reorderError, variant: 'error' }); },
  });
  const pending = membership.pending || blocked || operation !== null;
  const canDrag = selection.enabled && props.canManage && !pending && !viewer.isMobile && viewer.activeTab === 'videos';
  const dragAllowed = useRef(canDrag);
  useLayoutEffect(() => { dragAllowed.current = canDrag; }, [canDrag]);
  const [registry] = useState(courseDragRegistry);
  const [drag, setDrag] = useState<DeferredCourseDragState>({ engine: null, loading: false, failed: false, revision: 0 });
  const [deferred] = useState(() => deferredCourseDrag(setDrag));
  useLayoutEffect(() => { if (canDrag) deferred.start(); else deferred.stop(); return () => deferred.stop(); }, [deferred, canDrag]);
  const [bindings, setBindings] = useState<ReadonlyMap<number, CourseDragBinding>>(() => new Map());
  const onBinding = useCallback((id: number, binding: CourseDragBinding | null) => {
    setBindings(current => {
      const old = current.get(id);
      if (!binding && !old) return current;
      if (binding && old && old.attributes === binding.attributes && old.listeners.onPointerDown === binding.listeners.onPointerDown && old.listeners.onKeyDown === binding.listeners.onKeyDown && old.dragging === binding.dragging && old.style.transform === binding.style.transform && old.style.transition === binding.style.transition) return current;
      const next = new Map(current); if (binding) next.set(id, binding); else next.delete(id); return next;
    });
  }, []);
  const contextId = useId();
  useEffect(() => {
    if (!canDrag || !drag.engine || !deferred.hasInput()) return;
    const timer = setTimeout(() => deferred.handoff(bindings, registry, contextId), 0);
    return () => clearTimeout(timer);
  }, [canDrag, drag, deferred, bindings, registry, contextId]);
  const notifyDragFailure = useRef(false);
  useEffect(() => {
    if (drag.failed && !notifyDragFailure.current) void feedback.toast({ message: props.messages.reorderError, variant: 'error' });
    notifyDragFailure.current = drag.failed;
  }, [drag.failed, feedback, props.messages.reorderError]);
  const move = (id: number, target: number) => dragAllowed.current ? membership.move(id, target) : Promise.resolve();
  return { ...props, selection, viewer, membership, pending, canDrag, registry, drag, deferred, bindings, onBinding, contextId, move };
}
function CourseVideosState(props: Props) {
  const state = useVideosState(props);
  return <VideosContext value={state}>{props.children}
    <div id={state.contextId} style={{ display: 'none' }}>{COURSE_DRAG_INSTRUCTIONS}</div>
    {state.canDrag && state.drag.engine && <state.drag.engine.CourseDragEngine ids={state.membership.ids} disabled={state.pending} contextId={state.contextId}
      registry={state.registry} onBinding={state.onBinding} onMove={state.move} />}
  </VideosContext>;
}
export function CourseVideoRows() {
  const state = useVideos();
  if (!state.membership.ids.length) return state.empty;
  const byId = new Map(state.rows.map(row => [row.id, row.content]));
  return cloneElement(preparedElement<ComponentProps<'div'>>(state.list), { children: state.membership.ids.map(id => <CourseVideoRow key={id} id={id} template={byId.get(id)} />) });
}
function CourseVideoRow({ id, template }: { id: number; template: ReactNode }) {
  const state = useVideos(), selected = state.selection.selectedId === id;
  const attach = useCallback((node: HTMLDivElement | null) => state.registry.attachRow(id, node), [state.registry, id]);
  const binding = state.canDrag ? state.bindings.get(id) : undefined;
  const element = preparedElement<ComponentProps<'div'>>(template);
  const className = selected ? binding?.dragging ? state.rowClasses.selectedDragging : state.rowClasses.selected
    : binding?.dragging ? state.rowClasses.dragging : state.rowClasses.idle;
  return <RowContext value={id}>{cloneElement(element, { ref: attach, className,
    style: { ...element.props.style, ...(binding?.style ?? { opacity: 1 }) },
    onClick: () => { if (state.selection.enabled) { state.selection.select(id); state.viewer.revealPlayer(); } },
  })}</RowContext>;
}
export function CourseVideoTitle({ active, inactive }: { active: ReactNode; inactive: ReactNode }) {
  return useVideos().selection.selectedId === useRow() ? active : inactive;
}
export function CourseVideoDrag({ template }: { template: ReactNode }) {
  const state = useVideos(), id = useRow();
  const attach = useCallback((node: HTMLButtonElement | null) => state.registry.attachHandle(id, node), [state.registry, id]);
  if (state.viewer.isMobile || !state.canManage) return null;
  const binding = state.canDrag ? state.bindings.get(id) : undefined;
  return cloneElement(preparedElement<ComponentProps<'button'>>(template), { ref: attach, role: 'button', tabIndex: 0, 'aria-roledescription': 'sortable', ...binding?.attributes,
    'aria-describedby': state.contextId, 'aria-disabled': !state.canDrag, 'aria-busy': state.drag.loading,
    onClick: event => event.stopPropagation(),
    onFocus: () => { if (state.canDrag) state.deferred.warmup(); }, onPointerEnter: () => { if (state.canDrag) state.deferred.warmup(); },
    onPointerDown: event => {
      if (!state.canDrag) return;
      if (binding?.listeners.onPointerDown) binding.listeners.onPointerDown(event);
      else state.deferred.pointer(id, event.currentTarget, event.nativeEvent);
    },
    onKeyDown: event => {
      if (!state.canDrag) return;
      if (binding?.listeners.onKeyDown) binding.listeners.onKeyDown(event);
      else state.deferred.keyboard(id, event.currentTarget, event.nativeEvent);
    },
  });
}
export function CourseVideoRemove({ template, spinner }: { template: ReactNode; spinner: ReactNode }) {
  const state = useVideos(), id = useRow();
  if (!state.canManage) return null;
  const element = preparedElement<ComponentProps<'button'>>(template), removing = state.membership.removingId === id;
  return <span className="shrink-0" onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()}>
    {cloneElement(element, { disabled: state.pending || !state.selection.enabled, 'aria-busy': removing, children: removing ? spinner : element.props.children,
      onClick: () => { void state.membership.remove(id); },
    })}
  </span>;
}

export function CourseVideoAdd({ template }: { template: ReactNode }) {
  const state = useVideos();
  if (!state.canManage) return null;
  return <CourseLibraryPickerButton template={template} disabled={state.pending || !state.selection.enabled} />;
}
