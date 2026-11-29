import { COURSE_POINTER_ACTIVATION_DISTANCE } from './course-drag-contract';
export type PendingCoursePointer = {
  kind: 'pointer'; id: number; handle: HTMLButtonElement; activation: PointerEvent;
  latest: PointerEvent; activated: boolean; completed: boolean; signal: AbortSignal;
};
export type PendingCourseKeyboard = {
  kind: 'keyboard'; id: number; handle: HTMLButtonElement; activation: KeyboardEvent;
  keys: KeyboardEvent[]; completed: boolean; signal: AbortSignal;
};
export type PendingCourseGesture = PendingCoursePointer | PendingCourseKeyboard;

/** One pending gesture per mounted owner. No listeners exist until activation. */
export function courseGestureBuffer() {
  const lifetime = new AbortController();
  let current: PendingCourseGesture | null = null;
  let controller: AbortController | null = null;
  let remove = () => {};
  const cancel = () => { remove(); controller?.abort(); current = null; controller = null; };
  const watch = (gesture: PendingCourseGesture) => {
    const doc = gesture.handle.ownerDocument, view = doc.defaultView;
    const lostFocus = () => cancel();
    const hidden = () => { if (doc.hidden) cancel(); };
    const focus = (event: FocusEvent) => { if (event.target !== gesture.handle) cancel(); };
    const pointer = (event: PointerEvent) => {
      if (gesture.kind !== 'pointer' || event.pointerId !== gesture.activation.pointerId || gesture.completed) return;
      if (event.type === 'pointercancel') { cancel(); return; }
      gesture.latest = event;
      if (event.type === 'pointermove' && Math.hypot(event.clientX - gesture.activation.clientX, event.clientY - gesture.activation.clientY) > COURSE_POINTER_ACTIVATION_DISTANCE) gesture.activated = true;
      if (event.type === 'pointerup') gesture.completed = true;
    };
    const key = (event: KeyboardEvent) => {
      if (event.code === 'Escape' || event.code === 'Tab') { cancel(); return; }
      if (gesture.kind !== 'keyboard' || gesture.completed) return;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(event.code)) return;
      if (gesture.keys.length >= 64) { cancel(); return; }
      gesture.keys.push(event);
      gesture.completed = event.code === 'Space' || event.code === 'Enter';
      event.preventDefault(); event.stopPropagation();
    };
    doc.addEventListener('pointermove', pointer);
    doc.addEventListener('pointerup', pointer);
    doc.addEventListener('pointercancel', pointer);
    doc.addEventListener('keydown', key, true);
    doc.addEventListener('focusin', focus);
    doc.addEventListener('visibilitychange', hidden);
    view?.addEventListener('blur', lostFocus);
    view?.addEventListener('pagehide', lostFocus);
    remove = () => {
      doc.removeEventListener('pointermove', pointer);
      doc.removeEventListener('pointerup', pointer);
      doc.removeEventListener('pointercancel', pointer);
      doc.removeEventListener('keydown', key, true);
      doc.removeEventListener('focusin', focus);
      doc.removeEventListener('visibilitychange', hidden);
      view?.removeEventListener('blur', lostFocus);
      view?.removeEventListener('pagehide', lostFocus);
    };
  };
  const signal = () => { controller = new AbortController(); return AbortSignal.any([controller.signal, lifetime.signal]); };
  return {
    pointer(id: number, handle: HTMLButtonElement, event: PointerEvent) {
      if (current || lifetime.signal.aborted || !handle.isConnected || handle.closest('[hidden]') || !event.isPrimary || event.button !== 0) return false;
      current = { kind: 'pointer', id, handle, activation: event, latest: event, activated: false, completed: false, signal: signal() };
      watch(current); return true;
    },
    keyboard(id: number, handle: HTMLButtonElement, event: KeyboardEvent) {
      if (current || lifetime.signal.aborted || !handle.isConnected || handle.closest('[hidden]') || !['Space', 'Enter'].includes(event.code)) return false;
      event.preventDefault();
      current = { kind: 'keyboard', id, handle, activation: event, keys: [], completed: false, signal: signal() };
      watch(current); return true;
    },
    peek: () => current,
    take() {
      const gesture = current;
      if (gesture && (!gesture.handle.isConnected || gesture.handle.closest('[hidden]') || gesture.signal.aborted)) { cancel(); return null; }
      remove(); current = null;
      // The handed-off gesture still observes owner/controller disposal.
      return gesture;
    },
    cancel,
    dispose() { cancel(); lifetime.abort(); },
  };
}
