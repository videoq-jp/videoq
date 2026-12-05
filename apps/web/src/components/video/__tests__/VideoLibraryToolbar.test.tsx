import { fireEvent, render, screen } from '@testing-library/react';
import { VideoLibraryToolbar, LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '../VideoLibraryToolbar';

const labels = Object.fromEntries(LIBRARY_TOOLBAR_LABELS.map(key => [key, key])) as LibraryToolbarLabels;
const props = {
  labels,
  sortControl: null,
  statusFilter: 'all' as const,
  selectedTagIds: [],
  tags: [],
  tagManagement: null,
};

it('retains the active IME draft through query updates and publishes only the committed text', () => {
  const onSearchChange = vi.fn();
  const { rerender } = render(<VideoLibraryToolbar {...props} searchQuery="" onSearchChange={onSearchChange} />);
  const input = screen.getByRole('searchbox', { name: 'searchPlaceholder' });

  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'k' } });
  expect(input).toHaveValue('k');
  expect(onSearchChange).not.toHaveBeenCalled();

  // A delayed result or URL synchronization must not overwrite an unfinished IME draft.
  rerender(<VideoLibraryToolbar {...props} searchQuery="previous query" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('k');
  fireEvent.change(input, { target: { value: 'か' } });
  expect(input).toHaveValue('か');
  expect(onSearchChange).not.toHaveBeenCalled();

  fireEvent.compositionEnd(input, { data: 'か' });
  expect(onSearchChange).toHaveBeenCalledExactlyOnceWith('か');
  rerender(<VideoLibraryToolbar {...props} searchQuery="か" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('か');

  // Some browsers emit another input event for the already committed value.
  fireEvent.input(input, { target: { value: 'か' }, isComposing: false });
  expect(onSearchChange).toHaveBeenCalledTimes(1);

  rerender(<VideoLibraryToolbar {...props} searchQuery="back navigation" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('back navigation');
});

it('keeps ordinary typing, clearing and URL synchronization immediate', () => {
  const onSearchChange = vi.fn();
  const { rerender } = render(<VideoLibraryToolbar {...props} searchQuery="" onSearchChange={onSearchChange} />);
  const input = screen.getByRole('searchbox', { name: 'searchPlaceholder' });
  fireEvent.change(input, { target: { value: 'lecture' } });
  expect(onSearchChange).toHaveBeenLastCalledWith('lecture');
  rerender(<VideoLibraryToolbar {...props} searchQuery="lecture" onSearchChange={onSearchChange} />);
  fireEvent.change(input, { target: { value: '' } });
  expect(onSearchChange).toHaveBeenLastCalledWith('');
  rerender(<VideoLibraryToolbar {...props} searchQuery="" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('');
});
