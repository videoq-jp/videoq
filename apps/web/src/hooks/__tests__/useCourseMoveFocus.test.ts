import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCourseMoveFocus } from '../useCourseMoveFocus';

afterEach(() => { document.querySelectorAll('[data-focus-fixture]').forEach(node => node.remove()); vi.restoreAllMocks(); });
function control() {
  const button = document.createElement('button'); button.dataset.focusFixture = ''; document.body.append(button); return button;
}
describe('course reorder focus', () => {
  it('restores a blurred moved control and brings it into view', () => {
    const button = control(); const scroll = vi.fn(); button.scrollIntoView = scroll;
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({ top: 2000, bottom: 2048 } as DOMRect);
    const { result, rerender } = renderHook(useCourseMoveFocus);
    button.focus(); act(() => result.current(button)); button.blur();
    rerender();
    expect(button).toHaveFocus(); expect(scroll).toHaveBeenCalledWith({ block: 'center' });
  });
  it.each(['pointer', 'tab'] as const)('does not steal focus after a subsequent %s action', action => {
    const button = control(), other = control(); const { result, rerender } = renderHook(useCourseMoveFocus);
    button.focus(); act(() => result.current(button));
    if (action === 'pointer') fireEvent.pointerDown(other); else fireEvent.keyDown(button, { key: 'Tab' });
    button.blur(); rerender(); expect(button).not.toHaveFocus();
  });
  it('does not take focus from another control or focus an unmounted control', () => {
    const button = control(), other = control(); const { result, rerender } = renderHook(useCourseMoveFocus);
    button.focus(); act(() => result.current(button)); other.focus(); rerender(); expect(other).toHaveFocus();
    button.focus(); act(() => result.current(button)); button.remove(); rerender(); expect(other).not.toHaveFocus();
  });
});
