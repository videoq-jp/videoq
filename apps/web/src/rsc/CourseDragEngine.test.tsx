import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CourseDragEngine } from './CourseDragEngine';
import { courseDragRegistry } from './course-drag-contract';
const ids = [1, 2];
describe('detached course drag sensors', () => {
  it('attaches and removes sensors without replacing rows, handles or keyboard focus', async () => {
    const binding = vi.fn();
    const move = vi.fn(async () => {});
    function Harness() {
      const [registry] = useState(courseDragRegistry);
      const [enabled, setEnabled] = useState(false);
      return <>
        <ul>{ids.map(id => <li key={id} ref={node => registry.attachRow(id, node)} data-testid={`stable-row-${id}`}><button ref={node => registry.attachHandle(id, node)}>Drag {id}</button></li>)}</ul>
        <button onClick={() => setEnabled(value => !value)}>Toggle sensors</button>
        {enabled && <CourseDragEngine ids={ids} disabled={false} contextId="course-test" registry={registry} onBinding={binding} onMove={move} />}
      </>;
    }
    render(<Harness />);
    const row = screen.getByTestId('stable-row-1');
    const handle = screen.getByRole('button', { name: 'Drag 1' }); handle.focus();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle sensors' }));
    await waitFor(() => expect(binding).toHaveBeenCalledWith(1, expect.objectContaining({ dragging: false })));
    expect(screen.getByTestId('stable-row-1')).toBe(row);
    expect(screen.getByRole('button', { name: 'Drag 1' })).toBe(handle);
    expect(handle).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle sensors' }));
    await waitFor(() => expect(binding).toHaveBeenCalledWith(1, null));
    expect(screen.getByTestId('stable-row-1')).toBe(row); expect(handle).toHaveFocus();
    expect(move).not.toHaveBeenCalled();
  });
});
