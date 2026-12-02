import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { CourseOrdering, CourseDragHandle } from './CourseOrdering';
import { courseGestureBuffer } from './course-gesture-buffer';
import { resumeCourseKeyboard } from './course-keyboard-replay';
vi.unmock('react-router');
const reorder = vi.hoisted(() => vi.fn());
vi.mock('./course-order-mutation', () => ({ reorderCourseIds: reorder }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); reorder.mockReset(); });
function setup() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const row = this.closest('li'), list = row?.parentElement;
    const index = row && list ? Array.from(list.children).indexOf(row) : 0, top = Math.max(index, 0) * 60;
    return { x: 0, y: top, top, left: 0, right: 600, bottom: top + 60, width: 600, height: 60, toJSON: () => ({}) };
  });
  const rows = [1, 2].map(id => ({ id, content: <li><span>Course {id}</span><CourseDragHandle><button aria-label={`Drag ${id}`}>Grip</button></CourseDragHandle></li> }));
  const router = createMemoryRouter([{ path: '/', element: <CourseOrdering rows={rows} locale="en" list={<ul />} failure={null} /> }, { path: '/elsewhere', element: <p>Another screen</p> }]);
  render(<RouterProvider router={router} />);
  const handle = screen.getByLabelText<HTMLButtonElement>('Drag 1'); handle.focus();
  const buffer = courseGestureBuffer();
  buffer.keyboard(1, handle, new KeyboardEvent('keydown', { code: 'Space', key: ' ', cancelable: true }));
  return { buffer, handle, router, context: handle.getAttribute('aria-describedby')! };
}
const environment = {
  dispatch(target: EventTarget, event: KeyboardEvent) { act(() => { target.dispatchEvent(event); }); },
  async frame() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); },
};
describe('pending keyboard handoff to real sortable sensors', () => {
  it('replays a complete first gesture after its original keys and release already occurred', async () => {
    reorder.mockResolvedValue(undefined);
    const { buffer, handle, context } = setup();
    try {
      handle.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, cancelable: true }));
      handle.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
      const gesture = buffer.take(); if (gesture?.kind !== 'keyboard') throw new Error('Expected keys');
      expect(await resumeCourseKeyboard(gesture, context, environment)).toBe(true);
      await waitFor(() => expect(reorder).toHaveBeenCalledTimes(1));
      expect(reorder.mock.calls[0][0]).toEqual([2, 1]);
      expect(screen.getByLabelText('Drag 1')).toBe(handle);
    } finally { buffer.dispose(); }
  });
  it('does not start a disposed owner gesture', async () => {
    const { buffer, context } = setup(); const gesture = buffer.take(); buffer.dispose();
    if (gesture?.kind !== 'keyboard') throw new Error('Expected keys');
    expect(await resumeCourseKeyboard(gesture, context, environment)).toBe(false);
    expect(reorder).not.toHaveBeenCalled();
  });
  it('removes the active keyboard sensor when the original ordering screen unmounts', async () => {
    const { buffer, context, router } = setup();
    try {
      const gesture = buffer.take(); if (gesture?.kind !== 'keyboard') throw new Error('Expected keys');
      expect(await resumeCourseKeyboard(gesture, context, environment)).toBe(true);
      await act(async () => { await router.navigate('/elsewhere'); });
      expect(screen.getByText('Another screen')).toBeVisible();
      const key = new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
      act(() => { document.dispatchEvent(key); });
      expect(key.defaultPrevented).toBe(false);
      expect(reorder).not.toHaveBeenCalled();
    } finally { buffer.dispose(); }
  });
  it('cancels after activation if focus moves before the buffered completion', async () => {
    const { buffer, handle, context } = setup();
    try {
      handle.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, cancelable: true }));
      handle.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true }));
      const gesture = buffer.take(); if (gesture?.kind !== 'keyboard') throw new Error('Expected keys');
      let advances = 0;
      const result = await resumeCourseKeyboard(gesture, context, { ...environment, async frame() {
        await environment.frame(); if (++advances === 1) { const other = document.createElement('button'); document.body.append(other); other.focus(); other.remove(); }
      } });
      expect(result).toBe(false); expect(reorder).not.toHaveBeenCalled();
      await waitFor(() => expect(handle).not.toHaveAttribute('aria-pressed', 'true'));
    } finally { buffer.dispose(); }
  });
});
