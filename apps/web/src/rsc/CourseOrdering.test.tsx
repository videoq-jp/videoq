import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CourseOrdering, CourseDragHandle, CourseMoveButton, CourseOpenButton, CourseOrderNotice } from './CourseOrdering';
vi.unmock('react-router');
const reorder = vi.hoisted(() => vi.fn());
vi.mock('./course-order-mutation', () => ({ reorderCourseIds: reorder }));
afterEach(() => { vi.restoreAllMocks(); });
function setup(ids = [1, 2]) {
  const loader = vi.fn(() => null);
  const rows = ids.map(id => ({ id, content: <li className="border-b border-solid-gray-200" data-testid={`row-${id}`}><CourseOpenButton to={`/course/${id}`}><button>Course {id}</button></CourseOpenButton><CourseDragHandle><button aria-label={`Drag ${id}`}>Grip</button></CourseDragHandle><CourseMoveButton direction="up"><button aria-label={`Up ${id}`}>Up</button></CourseMoveButton><CourseMoveButton direction="down"><button aria-label={`Down ${id}`}>Down</button></CourseMoveButton><CourseOrderNotice labels={{ first: "First course", last: "Last course", saving: "Saving order" }}><p /></CourseOrderNotice></li> }));
  const router = createMemoryRouter([{ path: '/', loader, element: <CourseOrdering rows={rows} locale="en" list={<ul aria-label="Owned" className="original-list" />} failure={<p role="alert">Save failed</p>} /> }, { path: '/course/:id', element: <p>Detail</p> }], { initialEntries: ['/'], hydrationData: { loaderData: { '0': null } } });
  render(<RouterProvider router={router} />);
  return { router, loader };
}
describe('prepared course sorting controls', () => {
  it('keeps boundary buttons disabled and drag handles immediately available', () => {
    setup();
    expect(screen.getByLabelText('Up 1')).toHaveAccessibleDescription('First course');
    expect(screen.getByLabelText('Down 2')).toHaveAccessibleDescription('Last course');
    expect(screen.getByLabelText('Down 1')).not.toHaveAttribute('aria-describedby');
    expect(screen.getByLabelText('Up 1')).toHaveAttribute('aria-disabled', 'true'); expect(screen.getByLabelText('Down 2')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByLabelText('Drag 1')).toHaveAttribute('aria-roledescription', 'sortable');
    expect(screen.getByLabelText('Drag 1')).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByRole('list', { name: 'Owned' })).toHaveClass('original-list');
  });
  it('keeps server accessibility instruction IDs stable across repeated renders', () => {
    const { router } = setup();
    const references = () => {
      const root = document.createElement('div');
      root.innerHTML = renderToStaticMarkup(<RouterProvider router={router} />);
      return [...root.querySelectorAll('button[aria-describedby]')].map(button => button.getAttribute('aria-describedby'));
    };
    const first = references();
    expect(first).toHaveLength(4);
    expect(references()).toEqual(first);
  });
  it('uses one optimistic save from the original down control and restores rows on failure', async () => {
    reorder.mockClear(); let fail!: (reason: Error) => void;
    reorder.mockImplementationOnce(() => new Promise<void>((_, reject) => { fail = reject; }));
    const { loader } = setup();
    screen.getByLabelText('Down 1').focus();
    fireEvent.click(screen.getByLabelText('Down 1'));
    await waitFor(() => expect(reorder).toHaveBeenCalledTimes(1));
    expect(within(screen.getByRole('list', { name: 'Owned' })).getAllByRole('listitem').map(row => row.dataset.testid)).toEqual(['row-2', 'row-1']);
    expect(screen.getByLabelText('Down 2')).toHaveAttribute('aria-disabled', 'true'); expect(screen.getByLabelText('Drag 1')).toHaveAttribute('aria-disabled', 'true');
    expect(reorder.mock.calls[0][0]).toEqual([2, 1]);
    expect(screen.getByLabelText('Down 1')).toHaveAccessibleDescription('Saving order');
    expect(screen.getByLabelText('Down 1')).toHaveFocus();
    fireEvent.click(screen.getByLabelText('Down 1'));
    expect(reorder).toHaveBeenCalledTimes(1);
    await act(async () => { fail(new Error('Unavailable')); });
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
    expect(within(screen.getByRole('list', { name: 'Owned' })).getAllByRole('listitem').map(row => row.dataset.testid)).toEqual(['row-1', 'row-2']);
    expect(screen.getByLabelText('Up 1')).toHaveAccessibleDescription('First course');
    expect(screen.getByLabelText('Down 2')).toHaveAccessibleDescription('Last course');
    expect(screen.queryByText('Saving order')).not.toBeInTheDocument();
    expect(loader).not.toHaveBeenCalled();
  });
  it('saves keyboard sorting through the original sortable sensor', async () => {
    reorder.mockClear(); reorder.mockResolvedValueOnce(undefined);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const row = this.closest('li'), list = row?.parentElement;
      const index = row && list ? Array.from(list.children).indexOf(row) : 0;
      const top = Math.max(index, 0) * 60;
      return { x: 0, y: top, top, left: 0, right: 600, bottom: top + 60, width: 600, height: 60, toJSON: () => ({}) };
    });
    setup();
    const handle = screen.getByLabelText('Drag 1'); handle.focus();
    fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
    await waitFor(() => expect(handle).toHaveAttribute('aria-pressed', 'true'));
    // KeyboardSensor attaches its document listener on the next task.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    fireEvent.keyDown(document, { key: 'ArrowDown', code: 'ArrowDown' });
    await waitFor(() => expect(screen.getByTestId('row-1').style.transform).not.toBe(''));
    fireEvent.keyDown(document, { key: ' ', code: 'Space' });
    await waitFor(() => expect(reorder).toHaveBeenCalledTimes(1));
    expect(reorder.mock.calls[0][0]).toEqual([2, 1]);
  });
  it('keeps a single owned row free of sorting controls and preserves navigation', async () => {
    const { router } = setup([1]);
    expect(screen.queryByLabelText('Drag 1')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Up 1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Course 1' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/course/1'));
  });
});
