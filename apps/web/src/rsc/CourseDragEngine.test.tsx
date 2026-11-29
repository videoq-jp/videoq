import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CourseDragEngine } from './CourseDragEngine';
import { courseDragRegistry } from './course-drag-contract';
const ids = [1, 2];
describe('detached course drag sensors', () => {
  it.each(['li', 'div'] as const)('attaches and removes sensors for %s rows without replacing DOM or keyboard focus', async tag => {
    const binding = vi.fn();
    const move = vi.fn(async () => {});
    function Harness() {
      const [registry] = useState(courseDragRegistry);
      const [enabled, setEnabled] = useState(false);
      const Row = tag, List = tag === 'li' ? 'ul' : 'div';
      return <>
        <List>{ids.map(id => <Row key={id} ref={(node: HTMLElement | null) => registry.attachRow(id, node)} data-testid={`stable-row-${id}`}><button ref={node => registry.attachHandle(id, node)}>Drag {id}</button></Row>)}</List>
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
