import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useDialog } from '@/components/ui/dialog';
import { BrowseFormSurface } from './BrowseFormSurface';

function Harness({ direct = false }: { direct?: boolean }) {
  const [open, setOpen] = useState(direct);
  const [version, setVersion] = useState(0);
  const dialog = useDialog({ open: false, onOpenChange: () => {} });
  return <>
    <button key={version} data-course-action="create" onClick={() => setOpen(true)}>Create course</button>
    <button onClick={() => setVersion(value => value + 1)}>Replace opener</button>
    <button onClick={() => setOpen(false)}>Finish elsewhere</button>
    {open && <BrowseFormSurface inline dialog={dialog} width="100%" returnFocusSelector="[data-course-action=create]">
      <h2 {...dialog.headingProps} tabIndex={-1}>Course form</h2>
      <button onClick={() => setOpen(false)}>Cancel</button>
    </BrowseFormSurface>}
  </>;
}

describe('page form focus lifecycle', () => {
  it('returns a directly opened form to its page action', () => {
    render(<Harness direct />);
    expect(screen.getByRole('heading')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Create course' })).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uses the current action if the original opener was replaced during loading', () => {
    render(<Harness />);
    const original = screen.getByRole('button', { name: 'Create course' });
    act(() => original.focus());
    fireEvent.click(original);
    fireEvent.click(screen.getByRole('button', { name: 'Replace opener' }));
    expect(original.isConnected).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Create course' })).toHaveFocus();
  });

  it('does not move focus back when completion occurs after the user moved elsewhere', () => {
    render(<Harness direct />);
    const outside = screen.getByRole('button', { name: 'Finish elsewhere' });
    act(() => outside.focus());
    fireEvent.click(outside);
    expect(outside).toHaveFocus();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
