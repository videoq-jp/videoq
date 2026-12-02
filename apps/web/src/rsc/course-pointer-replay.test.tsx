import { useCallback, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { CourseDragEngine } from './CourseDragEngine';
import { courseDragRegistry, type CourseDragBinding } from './course-drag-contract';
import { courseGestureBuffer } from './course-gesture-buffer';
import { resumeCoursePointer } from './course-pointer-replay';
const ids = [1, 2, 3];
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function pointer(type: string, y: number) {
  return new window.PointerEvent(type, { clientX: 10, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, bubbles: true, cancelable: true });
}
function setup(moveY = 80) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const row = this.closest('li'), list = row?.parentElement;
    const top = row && list ? Array.from(list.children).indexOf(row) * 60 : 0;
    return { x: 0, y: top, top, left: 0, right: 600, bottom: top + 60, width: 600, height: 60, toJSON: () => ({}) };
  });
  const registry = courseDragRegistry(), move = vi.fn(async () => {});
  const steps: (() => void)[] = [];
  const advance = () => new Promise<void>(resolve => { steps.push(resolve); });
  function Harness() {
    const [bindings, setBindings] = useState<ReadonlyMap<number, CourseDragBinding>>(() => new Map());
    const update = useCallback((id: number, binding: CourseDragBinding | null) => setBindings(current => {
      const previous = current.get(id);
      if (!previous && !binding) return current;
      if (previous && binding && previous.attributes === binding.attributes && previous.listeners.onPointerDown === binding.listeners.onPointerDown && previous.style.transform === binding.style.transform && previous.style.transition === binding.style.transition) return current;
      const next = new Map(current); if (binding) next.set(id, binding); else next.delete(id); return next;
    }), []);
    return <><ul>{ids.map(id => <li key={id} ref={node => registry.attachRow(id, node)} style={bindings.get(id)?.style}><span>Course {id}</span><button ref={node => registry.attachHandle(id, node)} {...bindings.get(id)?.attributes} {...bindings.get(id)?.listeners} aria-label={`Drag ${id}`}>Grip</button></li>)}</ul><CourseDragEngine ids={ids} disabled={false} contextId="pointer-test" registry={registry} onBinding={update} onMove={move} advancePointer={advance} /></>;
  }
  render(<Harness />);
  const buffer = courseGestureBuffer();
  const handle = screen.getByLabelText<HTMLButtonElement>('Drag 1');
  buffer.pointer(1, handle, pointer('pointerdown', 20));
  document.dispatchEvent(pointer('pointermove', moveY));
  const tick = async () => { await waitFor(() => expect(steps.length).toBeGreaterThan(0)); await act(async () => { steps.shift()!(); await Promise.resolve(); }); };
  const dispatch = (target: EventTarget, event: PointerEvent) => { act(() => { target.dispatchEvent(event); }); };
  return { buffer, registry, move, tick, dispatch, handle };
}
describe('buffered pointer handoff through actual DND collision handling', () => {
  it('keeps normal already-loaded pointer gestures on the original sensor path', async () => {
    const app = setup(); app.buffer.cancel();
    app.dispatch(app.handle, pointer('pointerdown', 20));
    app.dispatch(document, pointer('pointermove', 80));
    app.dispatch(document, pointer('pointermove', 90));
    app.dispatch(document, pointer('pointerup', 90));
    await waitFor(() => expect(app.move).toHaveBeenCalledWith(1, 2));
    expect(app.move).toHaveBeenCalledTimes(1); app.buffer.dispose();
  });
  it('finishes a first drag that was already released before the sensor loaded', async () => {
    const app = setup();
    try {
      document.dispatchEvent(pointer('pointerup', 80));
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      expect(resumeCoursePointer(gesture, app.registry, app.dispatch)).toBe(true);
      await app.tick(); await app.tick();
      await waitFor(() => expect(app.move).toHaveBeenCalledWith(1, 2));
      expect(app.move).toHaveBeenCalledTimes(1); expect(screen.getByLabelText('Drag 1')).toBe(app.handle);
    } finally { app.buffer.dispose(); }
  });
  it('does not lose a release arriving immediately after a still-held gesture is handed off', async () => {
    const app = setup();
    try {
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      expect(resumeCoursePointer(gesture, app.registry, app.dispatch)).toBe(true);
      app.dispatch(document, pointer('pointerup', 80));
      expect(app.move).not.toHaveBeenCalled();
      await app.tick(); await app.tick();
      await waitFor(() => expect(app.move).toHaveBeenCalledWith(1, 2));
      expect(app.move).toHaveBeenCalledTimes(1);
    } finally { app.buffer.dispose(); }
  });
  it('uses newer native movement instead of overwriting it with buffered coordinates', async () => {
    const app = setup();
    try {
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      resumeCoursePointer(gesture, app.registry, app.dispatch);
      app.dispatch(document, pointer('pointermove', 140));
      await app.tick(); await app.tick();
      app.dispatch(document, pointer('pointerup', 140));
      await waitFor(() => expect(app.move).toHaveBeenCalledWith(1, 3));
      expect(app.move).toHaveBeenCalledTimes(1);
    } finally { app.buffer.dispose(); }
  });
  it('does not activate or save when the owner was disposed before handoff', () => {
    const app = setup(); const gesture = app.buffer.take(); app.buffer.dispose();
    if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
    expect(resumeCoursePointer(gesture, app.registry, app.dispatch)).toBe(false);
    expect(app.move).not.toHaveBeenCalled();
  });
  it('cancels an already released replay if the owner disappears before its drop', async () => {
    const app = setup();
    document.dispatchEvent(pointer('pointerup', 80));
    const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
    resumeCoursePointer(gesture, app.registry, app.dispatch);
    await app.tick(); act(() => { app.buffer.dispose(); }); await app.tick();
    expect(app.move).not.toHaveBeenCalled();
  });
  it('does not drop onto an old row binding after that handle is removed', async () => {
    const app = setup();
    try {
      document.dispatchEvent(pointer('pointerup', 80));
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      resumeCoursePointer(gesture, app.registry, app.dispatch);
      await app.tick(); app.registry.attachHandle(1, null); await app.tick();
      expect(app.move).not.toHaveBeenCalled();
    } finally { app.buffer.dispose(); }
  });
  it('cancels a held gesture when its row binding disappears just before native release', async () => {
    const app = setup();
    try {
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      resumeCoursePointer(gesture, app.registry, app.dispatch);
      app.registry.attachHandle(1, null); app.dispatch(document, pointer('pointerup', 80));
      await app.tick();
      expect(app.move).not.toHaveBeenCalled();
      expect(app.handle).not.toHaveAttribute('aria-pressed', 'true');
    } finally { app.buffer.dispose(); }
  });
  it('honors a native pointercancel after the held gesture has resumed', async () => {
    const app = setup();
    try {
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      resumeCoursePointer(gesture, app.registry, app.dispatch);
      app.dispatch(document, pointer('pointercancel', 80));
      await app.tick();
      expect(app.move).not.toHaveBeenCalled();
      expect(app.handle).not.toHaveAttribute('aria-pressed', 'true');
    } finally { app.buffer.dispose(); }
  });
  it('keeps a threshold-crossed held gesture active even if it returned close to its start', async () => {
    const app = setup();
    try {
      document.dispatchEvent(pointer('pointermove', 25));
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      expect(gesture.activated).toBe(true);
      resumeCoursePointer(gesture, app.registry, app.dispatch);
      await app.tick(); await app.tick();
      expect(app.handle).toHaveAttribute('aria-pressed', 'true'); expect(app.move).not.toHaveBeenCalled();
    } finally { act(() => { app.buffer.dispose(); }); }
  });
  it('retains the original 8-pixel activation threshold', async () => {
    const app = setup(25);
    try {
      document.dispatchEvent(pointer('pointerup', 25));
      const gesture = app.buffer.take(); if (gesture?.kind !== 'pointer') throw new Error('Expected pointer');
      resumeCoursePointer(gesture, app.registry, app.dispatch);
      expect(app.move).not.toHaveBeenCalled();
      expect(app.handle).not.toHaveAttribute('aria-pressed', 'true');
    } finally { app.buffer.dispose(); }
  });
});
