import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowseTagChoice } from './BrowseTagChoice';

afterEach(cleanup);
it('toggles once from the label or Space and exposes a named checked state', async () => {
  const toggle = vi.fn();
  function Example() {
    const [selected, setSelected] = useState(false);
    return <BrowseTagChoice tag={{ id: 7, name: 'Research', color: 'blue', video_count: 12 }} selected={selected}
      onToggle={id => { toggle(id); setSelected(value => !value); }} />;
  }
  const user = userEvent.setup();
  render(<Example />);
  const checkbox = screen.getByRole('checkbox', { name: 'Research (12)' });
  expect(checkbox).not.toBeChecked();
  await user.click(screen.getByText('Research (12)'));
  expect(checkbox).toBeChecked();
  expect(toggle).toHaveBeenCalledExactlyOnceWith(7);
  checkbox.focus();
  await user.keyboard(' ');
  expect(checkbox).not.toBeChecked();
  expect(toggle).toHaveBeenCalledTimes(2);
  expect(checkbox).toHaveFocus();
});
