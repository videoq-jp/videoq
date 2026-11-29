import { afterEach, describe, expect, it } from 'vitest';
import { courseGestureBuffer } from './course-gesture-buffer';
function pointer(type: string, x: number, y: number, id = 1) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, { clientX: { value: x }, clientY: { value: y }, pointerId: { value: id }, isPrimary: { value: true }, button: { value: 0 } });
  return event as PointerEvent;
}
const active: ReturnType<typeof courseGestureBuffer>[] = [];
function setup() {
  const buffer = courseGestureBuffer(); active.push(buffer);
  const handle = document.createElement('button'); document.body.append(handle); handle.focus();
  return { buffer, handle };
}
afterEach(() => { active.splice(0).forEach(buffer => buffer.dispose()); document.body.replaceChildren(); });
describe('pending first course gesture', () => {
  it('retains the initial pointer and final coordinates when release precedes sensor readiness', () => {
    const { buffer, handle } = setup();
    const down = pointer('pointerdown', 10, 20);
    expect(buffer.pointer(7, handle, down)).toBe(true);
    document.dispatchEvent(pointer('pointermove', 10, 90, 2));
    expect(buffer.peek()?.kind === 'pointer' && buffer.peek()?.completed).toBe(false);
    document.dispatchEvent(pointer('pointermove', 10, 80));
    document.dispatchEvent(pointer('pointerup', 10, 85));
    const saved = buffer.take();
    expect(saved).toMatchObject({ kind: 'pointer', id: 7, completed: true });
    if (saved?.kind !== 'pointer') throw new Error('Expected pointer gesture');
    expect(saved.activation).toBe(down); expect(saved.latest.clientY).toBe(85);
    expect(saved.handle).toBe(handle); expect(saved.signal.aborted).toBe(false);
    expect(buffer.peek()).toBeNull();
    document.dispatchEvent(pointer('pointermove', 10, 300));
    expect(saved.latest.clientY).toBe(85);
    buffer.dispose(); expect(saved.signal.aborted).toBe(true);
  });
  it('buffers keyboard movement and completion in order without allowing native scroll', () => {
    const { buffer, handle } = setup();
    const start = new KeyboardEvent('keydown', { code: 'Space', cancelable: true });
    expect(buffer.keyboard(1, handle, start)).toBe(true); expect(start.defaultPrevented).toBe(true);
    for (const code of ['ArrowDown', 'ArrowDown', 'Space']) {
      const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
      handle.dispatchEvent(event); expect(event.defaultPrevented).toBe(true);
    }
    const saved = buffer.take();
    if (saved?.kind !== 'keyboard') throw new Error('Expected keyboard gesture');
    expect(saved.keys.map(event => event.code)).toEqual(['ArrowDown', 'ArrowDown', 'Space']);
    expect(saved.completed).toBe(true);
  });
  it.each(['Escape', 'Tab'])('cancels rather than replaying after %s', code => {
    const { buffer, handle } = setup(); buffer.keyboard(1, handle, new KeyboardEvent('keydown', { code: 'Space' }));
    const signal = buffer.peek()!.signal;
    handle.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    expect(buffer.take()).toBeNull(); expect(signal.aborted).toBe(true);
  });
  it('cancels pointercancel and ignores other pointers', () => {
    const { buffer, handle } = setup(); buffer.pointer(1, handle, pointer('pointerdown', 0, 0));
    document.dispatchEvent(pointer('pointercancel', 0, 0, 2)); expect(buffer.peek()).not.toBeNull();
    const signal = buffer.peek()!.signal;
    document.dispatchEvent(pointer('pointercancel', 0, 0));
    expect(buffer.peek()).toBeNull(); expect(signal.aborted).toBe(true);
  });
  it('never replaces a pending gesture with a second activation', () => {
    const { buffer, handle } = setup(); buffer.pointer(1, handle, pointer('pointerdown', 0, 0));
    document.dispatchEvent(pointer('pointerup', 0, 60));
    expect(buffer.pointer(2, handle, pointer('pointerdown', 0, 0))).toBe(false);
    expect(buffer.peek()?.id).toBe(1);
  });
  it.each(['blur', 'pagehide'])('abandons pending work on window %s', name => {
    const { buffer, handle } = setup(); buffer.pointer(1, handle, pointer('pointerdown', 0, 0));
    const signal = buffer.peek()!.signal; window.dispatchEvent(new Event(name));
    expect(buffer.take()).toBeNull(); expect(signal.aborted).toBe(true);
  });
  it('cancels keyboard work when focus leaves the handle', () => {
    const { buffer, handle } = setup(); buffer.keyboard(1, handle, new KeyboardEvent('keydown', { code: 'Enter' }));
    const other = document.createElement('button'); document.body.append(other); other.focus();
    expect(buffer.take()).toBeNull();
  });
  it('does not hand a removed row handle to a newly loaded sensor', () => {
    const { buffer, handle } = setup(); buffer.pointer(1, handle, pointer('pointerdown', 0, 0));
    const signal = buffer.peek()!.signal;
    handle.remove();
    expect(buffer.take()).toBeNull(); expect(signal.aborted).toBe(true);
  });
  it('stops an already handed-off gesture when its owner is disposed', () => {
    const { buffer, handle } = setup(); buffer.keyboard(1, handle, new KeyboardEvent('keydown', { code: 'Enter' }));
    const gesture = buffer.take()!;
    buffer.dispose(); expect(gesture.signal.aborted).toBe(true);
    expect(buffer.pointer(1, handle, pointer('pointerdown', 0, 0))).toBe(false);
  });
});
