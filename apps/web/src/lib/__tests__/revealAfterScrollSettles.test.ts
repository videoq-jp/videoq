import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { revealAfterScrollSettles } from '../revealAfterScrollSettles';
let callbacks: Map<number, FrameRequestCallback>;
let nextId: number;
let scrollY: number;
let timestamp: number;
let target: HTMLDivElement;
const step = (count = 1) => { for (let index = 0; index < count; index++) { const current = [...callbacks.values()]; callbacks.clear(); timestamp += 16; current.forEach(callback => callback(timestamp)); } };
beforeEach(() => {
  callbacks = new Map(); nextId = 0; scrollY = 0; timestamp = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callbacks.set(++nextId, callback); return nextId; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id));
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
  target = document.createElement('div'); target.tabIndex = -1; document.body.append(target); target.focus();
  target.scrollIntoView = vi.fn();
});
afterEach(() => { target.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe('revealing recovered results', () => {
  it('waits through continuing scroll movement and reveals once after settling', () => {
    revealAfterScrollSettles(target);
    for (let index = 0; index < 12; index++) { scrollY += 20; step(); }
    expect(target.scrollIntoView).not.toHaveBeenCalled();
    step(12);
    expect(target.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'instant' });
    step(12);
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });
  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown', 'pagehide', 'blur', 'visibilitychange'])('lets a new %s action cancel the reveal', event => {
    revealAfterScrollSettles(target); step(2); window.dispatchEvent(new Event(event)); step(12);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });
  it('does not move the viewport after focus leaves the results', () => {
    revealAfterScrollSettles(target); target.blur(); step(12);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });
  it('cancels pending work when its owner unmounts', () => {
    const cancel = revealAfterScrollSettles(target); cancel(); target.remove(); step(12);
    expect(target.scrollIntoView).not.toHaveBeenCalled(); expect(callbacks.size).toBe(0);
  });
});
