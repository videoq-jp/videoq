import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import * as actualEngine from './CourseDragEngine';
import { CourseOrdering, CourseDragHandle } from './CourseOrdering';
import { deferredCourseDrag } from './deferred-course-drag';
vi.unmock('react-router');
const load = vi.hoisted(() => vi.fn());
const reorder = vi.hoisted(() => vi.fn());
vi.mock('./course-drag-loader', () => ({ loadCourseDragEngine: load }));
vi.mock('./course-order-mutation', () => ({ reorderCourseIds: reorder }));
beforeEach(() => { load.mockReset(); reorder.mockReset(); reorder.mockResolvedValue(undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });
function pendingModule() {
  let resolve!: (module: typeof actualEngine) => void, reject!: (error: Error) => void;
  const promise = new Promise<typeof actualEngine>((yes, no) => { resolve = yes; reject = no; });
  load.mockReturnValueOnce(promise);
  return { resolve: () => resolve(actualEngine), reject };
}
function setup(strict = false) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const row = this.closest('li'), list = row?.parentElement;
    const top = row && list ? Array.from(list.children).indexOf(row) * 60 : 0;
    return { x: 0, y: top, top, left: 0, right: 600, bottom: top + 60, width: 600, height: 60, toJSON: () => ({}) };
  });
  const rows = [1, 2].map(id => ({ id, content: <li data-testid={`row-${id}`}><span>Course {id}</span><CourseDragHandle><button aria-label={`Drag ${id}`}>Grip</button></CourseDragHandle></li> }));
  const router = createMemoryRouter([{ path: '/', element: <div data-testid="private"><CourseOrdering rows={rows} locale="en" list={<ul />} failure={<p role="alert">Unavailable</p>} retry={<button>Reload</button>} /></div> }, { path: '/elsewhere', element: <p>Another screen</p> }]);
  const app = <RouterProvider router={router} />;
  render(strict ? <StrictMode>{app}</StrictMode> : app);
  return { router, handle: screen.getByLabelText<HTMLButtonElement>('Drag 1') };
}
function pointer(type: 'pointerDown' | 'pointerMove' | 'pointerUp', target: Element | Document, y: number, pointerType = 'mouse') {
  fireEvent[type](target, { clientX: 10, clientY: y, pointerId: 1, pointerType, isPrimary: true, button: 0, buttons: type === 'pointerUp' ? 0 : 1 });
}
describe('deferred course controls with real engine modules', () => {
  it('does not import DND during initial rendering and provides the original keyboard instructions', async () => {
    const { handle } = setup();
    await act(async () => { await Promise.resolve(); });
    expect(load).not.toHaveBeenCalled();
    const id = handle.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)).toHaveTextContent('To pick up a draggable item, press the space bar.');
    expect(handle).toHaveAttribute('aria-disabled', 'false');
  });
  it('deduplicates focus and pointer preloading without starting a drag', async () => {
    const module = pendingModule(); const { handle } = setup();
    act(() => { handle.focus(); }); fireEvent.pointerEnter(handle);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(handle).toHaveAttribute('aria-busy', 'true');
    await act(async () => { module.resolve(); });
    await waitFor(() => expect(handle).toHaveAttribute('aria-busy', 'false'));
    expect(reorder).not.toHaveBeenCalled(); expect(screen.getByLabelText('Drag 1')).toBe(handle);
  });
  it.each([{ strict: false, pointerType: 'mouse' }, { strict: true, pointerType: 'mouse' }, { strict: false, pointerType: 'touch' }])('preserves a complete cold pointer gesture and DOM identity (%o)', async ({ strict, pointerType }) => {
    const module = pendingModule(); const { handle } = setup(strict), row = screen.getByTestId('row-1');
    pointer('pointerDown', handle, 20, pointerType); pointer('pointerMove', document, 80, pointerType); pointer('pointerUp', document, 80, pointerType);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(reorder).not.toHaveBeenCalled();
    await act(async () => { module.resolve(); });
    await waitFor(() => expect(reorder).toHaveBeenCalledTimes(1));
    expect(reorder.mock.calls[0][0]).toEqual([2, 1]);
    expect(screen.getByLabelText('Drag 1')).toBe(handle); expect(screen.getByTestId('row-1')).toBe(row);
  });
  it('hands a still-held cold pointer gesture back to the native sensor', async () => {
    const module = pendingModule(); const { handle } = setup();
    pointer('pointerDown', handle, 20); pointer('pointerMove', document, 80);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => { module.resolve(); });
    await waitFor(() => expect(handle).toHaveAttribute('aria-pressed', 'true'));
    pointer('pointerMove', document, 90); pointer('pointerUp', document, 90);
    await waitFor(() => expect(reorder).toHaveBeenCalledTimes(1));
    expect(reorder.mock.calls[0][0]).toEqual([2, 1]);
  });
  it('preserves a complete cold keyboard gesture through module loading', async () => {
    const module = pendingModule(); const { handle } = setup();
    act(() => { handle.focus(); });
    for (const code of ['Space', 'ArrowDown', 'Space']) fireEvent.keyDown(handle, { code, key: code === 'Space' ? ' ' : code });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => { module.resolve(); });
    await waitFor(() => expect(reorder).toHaveBeenCalledTimes(1));
    expect(reorder.mock.calls[0][0]).toEqual([2, 1]);
    expect(screen.getByLabelText('Drag 1')).toBe(handle);
  });
  it('discards the original input after loading fails and permits a fresh attempt', async () => {
    const first = pendingModule(); const { handle } = setup();
    pointer('pointerDown', handle, 20); pointer('pointerMove', document, 80); pointer('pointerUp', document, 80);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => { first.reject(new Error('Unavailable')); });
    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable'); expect(screen.getByRole('button', { name: 'Reload' })).toBeVisible();
    const second = pendingModule();
    pointer('pointerDown', handle, 20); pointer('pointerMove', document, 80); pointer('pointerUp', document, 80);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => { second.resolve(); });
    await waitFor(() => expect(reorder).toHaveBeenCalledTimes(1));
    expect(reorder.mock.calls[0][0]).toEqual([2, 1]);
  });
  it('does not adopt a module or input from an ordering screen that was left', async () => {
    const module = pendingModule(); const { handle, router } = setup();
    pointer('pointerDown', handle, 20); pointer('pointerMove', document, 80); pointer('pointerUp', document, 80);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => { await router.navigate('/elsewhere'); module.resolve(); });
    expect(screen.getByText('Another screen')).toBeVisible(); expect(reorder).not.toHaveBeenCalled();
  });
  it('does not save an already loaded drag after session checking hides its content', async () => {
    const module = pendingModule(); const { handle } = setup();
    fireEvent.pointerEnter(handle); await act(async () => { module.resolve(); });
    await waitFor(() => expect(handle).toHaveAttribute('aria-busy', 'false'));
    pointer('pointerDown', handle, 20); pointer('pointerMove', document, 80); pointer('pointerMove', document, 90);
    await waitFor(() => expect(handle).toHaveAttribute('aria-pressed', 'true'));
    screen.getByTestId('private').hidden = true;
    pointer('pointerUp', document, 90);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(reorder).not.toHaveBeenCalled();
  });
  it('does not replay into private content hidden for session checking', async () => {
    const module = pendingModule(); const { handle } = setup();
    pointer('pointerDown', handle, 20); pointer('pointerMove', document, 80); pointer('pointerUp', document, 80);
    screen.getByTestId('private').hidden = true;
    await act(async () => { module.resolve(); });
    await waitFor(() => expect(handle).toHaveAttribute('aria-busy', 'false'));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
    expect(reorder).not.toHaveBeenCalled();
  });
});
describe('deferred module owner and timeout lifecycle', () => {
  it('times out once and ignores a late module before allowing a new attempt', async () => {
    vi.useFakeTimers(); const module = pendingModule(); const changed = vi.fn(); const controls = deferredCourseDrag(changed);
    controls.start(); controls.warmup();
    await vi.advanceTimersByTimeAsync(15000);
    expect(changed.mock.calls.at(-1)?.[0]).toMatchObject({ loading: false, failed: true, engine: null });
    module.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(changed.mock.calls.at(-1)?.[0]).toMatchObject({ failed: true, engine: null });
    load.mockResolvedValueOnce(actualEngine); controls.warmup(); await vi.advanceTimersByTimeAsync(0);
    expect(changed.mock.calls.at(-1)?.[0]).toMatchObject({ loading: false, failed: false, engine: actualEngine }); controls.stop();
  });
  it('ignores a late completion after its owner stopped', async () => {
    const module = pendingModule(); const changed = vi.fn(); const controls = deferredCourseDrag(changed);
    controls.start(); controls.warmup(); await Promise.resolve(); controls.stop(); changed.mockClear();
    module.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(changed).not.toHaveBeenCalled();
  });
});
