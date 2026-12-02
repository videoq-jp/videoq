import { courseGestureBuffer } from './course-gesture-buffer';
import { loadCourseDragEngine, type LoadedCourseDragEngine } from './course-drag-loader';
import type { CourseDragBinding, CourseDragRegistry } from './course-drag-contract';
export type DeferredCourseDragState = { engine: LoadedCourseDragEngine | null; loading: boolean; failed: boolean; revision: number };

/** Per-mounted-owner loading and input lifetime, independent of the presentation DOM. */
export function deferredCourseDrag(onState: (state: DeferredCourseDragState) => void) {
  let active = false, epoch = 0, revision = 0;
  let engine: LoadedCourseDragEngine | null = null;
  let pending: Promise<LoadedCourseDragEngine> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let buffer = courseGestureBuffer();
  const emit = (loading: boolean, failed: boolean) => onState({ engine, loading, failed, revision: ++revision });
  const warmup = () => {
    if (!active || engine || pending) return;
    const version = ++epoch;
    emit(true, false);
    const request = Promise.resolve().then(loadCourseDragEngine);
    pending = request;
    const timedOut = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Course controls unavailable')), 15000); });
    void Promise.race([request, timedOut]).then(loaded => {
      if (!active || epoch !== version) return;
      engine = loaded; pending = null; clearTimeout(timer); emit(false, false);
    }, () => {
      if (!active || epoch !== version) return;
      pending = null; clearTimeout(timer); buffer.cancel(); emit(false, true);
    });
  };
  return {
    start() { active = true; epoch++; pending = null; buffer = courseGestureBuffer(); emit(false, false); },
    stop() { active = false; epoch++; clearTimeout(timer); pending = null; buffer.dispose(); },
    warmup,
    hasInput: () => buffer.peek() !== null,
    pointer(id: number, handle: HTMLButtonElement, event: PointerEvent) {
      if (!active || !buffer.pointer(id, handle, event)) return;
      if (engine) emit(false, false); else warmup();
    },
    keyboard(id: number, handle: HTMLButtonElement, event: KeyboardEvent) {
      if (!active || !buffer.keyboard(id, handle, event)) return;
      if (engine) emit(false, false); else warmup();
    },
    handoff(bindings: ReadonlyMap<number, CourseDragBinding>, registry: CourseDragRegistry, contextId: string) {
      const next = buffer.peek();
      if (!active || !engine || !next || !bindings.has(next.id)) return;
      const gesture = buffer.take(); if (!gesture) return;
      if (gesture.kind === 'pointer') engine.resumeCoursePointer(gesture, registry);
      else {
        const version = epoch;
        void engine.resumeCourseKeyboard(gesture, contextId).catch(() => {
          if (active && epoch === version) { buffer.cancel(); emit(false, true); }
        });
      }
    },
  };
}
