import { PointerSensor, type PointerSensorOptions, type SensorInstance, type SensorProps } from '@dnd-kit/core';
import type { PendingCoursePointer } from './course-gesture-buffer';
import type { CourseDragRegistry } from './course-drag-contract';

type PointerReplayOptions = PointerSensorOptions & {
  registry: CourseDragRegistry;
  advance?: (signal: AbortSignal) => Promise<void>;
};
const advanceFrame = (signal: AbortSignal) => new Promise<void>(resolve => {
  const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
  const timer = setTimeout(done, 20);
  if (signal.aborted) done(); else signal.addEventListener('abort', done, { once: true });
});
const coordinates = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });
const crossedThreshold = (gesture: PendingCoursePointer) => gesture.activated;

/** Normal input uses the original sensor. A buffered input uses only public sensor callbacks. */
export class CoursePointerSensor implements SensorInstance {
  static activators = PointerSensor.activators;
  autoScrollEnabled = true;
  constructor(props: SensorProps<PointerReplayOptions>) {
    const gesture = props.options.registry.takePointer(Number(props.active), props.activeNode.activatorNode.current);
    if (!gesture) { new PointerSensor(props); return; }
    const doc = gesture.handle.ownerDocument, view = doc.defaultView;
    if (gesture.signal.aborted || !gesture.handle.isConnected || gesture.handle.closest('[hidden]') || !view || doc.hidden) { props.onAbort(props.active); props.onCancel(); return; }
    this.autoScrollEnabled = !gesture.completed;
    const validHandle = () => gesture.handle.isConnected && !gesture.handle.closest('[hidden]') && props.options.registry.handle(gesture.id) === gesture.handle;
    const advance = props.options.advance ?? advanceFrame;
    const local = new AbortController();
    const signal = AbortSignal.any([gesture.signal, local.signal]);
    const crossed = crossedThreshold(gesture);
    let active = true, ending = gesture.completed, replayed = !crossed, moved = false;
    let latestCoordinates = coordinates(gesture.latest);
    const visibility = () => { if (doc.hidden) local.abort(); };
    const lost = () => local.abort();
    const cleanup = () => {
      signal.removeEventListener('abort', abort);
      view.removeEventListener('blur', lost); view.removeEventListener('pagehide', lost);
      doc.removeEventListener('visibilitychange', visibility);
    };
    const finish = (callback: () => void) => { if (!active) return; active = false; cleanup(); callback(); };
    const abort = () => {
      if (!active) return;
      if (ending) finish(() => props.onCancel());
      else doc.dispatchEvent(new view.Event('pointercancel'));
    };
    signal.addEventListener('abort', abort, { once: true });
    view.addEventListener('blur', lost); view.addEventListener('pagehide', lost);
    doc.addEventListener('visibilitychange', visibility);
    if (gesture.completed) {
      if (!crossed) { props.onAbort(props.active); finish(() => props.onEnd()); return; }
      props.onStart(coordinates(gesture.activation));
    } else {
      new PointerSensor({ ...props, options: { ...props.options, ...(crossed ? { bypassActivationConstraint: () => true } : {}) },
        onMove: value => { if (!validHandle()) { abort(); return; } moved = true; latestCoordinates = value; props.onMove(value); },
        onEnd: () => {
          ending = true;
          if (!validHandle()) { abort(); return; }
          this.autoScrollEnabled = false;
          if (crossed && !replayed) { ending = true; props.onMove({ ...latestCoordinates }); }
          else finish(() => props.onEnd());
        },
        onCancel: () => finish(() => props.onCancel()),
      });
    }
    if (crossed) void (async () => {
      await advance(signal);
      if (!active || signal.aborted || !validHandle()) { abort(); return; }
      // A newer native move wins over buffered coordinates.
      if (!moved) props.onMove(coordinates(gesture.latest));
      await advance(signal);
      replayed = true;
      if (!active || signal.aborted || !validHandle()) { abort(); return; }
      if (ending) finish(() => props.onEnd());
    })().catch(() => abort());
  }
}

export function resumeCoursePointer(gesture: PendingCoursePointer, registry: CourseDragRegistry,
  dispatch: (target: EventTarget, event: PointerEvent) => void = (target, event) => { target.dispatchEvent(event); }) {
  const view = gesture.handle.ownerDocument.defaultView;
  if (gesture.signal.aborted || !gesture.handle.isConnected || gesture.handle.closest('[hidden]') || registry.handle(gesture.id) !== gesture.handle || !view || gesture.handle.ownerDocument.hidden) return false;
  const start = gesture.activation;
  registry.stagePointer(gesture);
  dispatch(gesture.handle, new view.PointerEvent('pointerdown', { bubbles: true, cancelable: true,
    clientX: start.clientX, clientY: start.clientY, pointerId: start.pointerId, pointerType: start.pointerType,
    isPrimary: true, button: 0, buttons: 1,
  }));
  // An unready/disabled handle did not instantiate the sensor; discard the staged record.
  return registry.takePointer(gesture.id, gesture.handle) === null;
}
