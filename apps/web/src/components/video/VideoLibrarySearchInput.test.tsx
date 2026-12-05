import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VideoLibrarySearchInput } from './VideoLibrarySearchInput';

afterEach(cleanup);

it('keeps the IME draft visible without searching until composition ends', () => {
  const onSearchChange = vi.fn();
  render(<VideoLibrarySearchInput value="" label="Search" onSearchChange={onSearchChange} />);
  const input = screen.getByRole('searchbox');
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'k' } });
  expect(input).toHaveValue('k');
  expect(onSearchChange).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '科学' } });
  fireEvent.compositionEnd(input);
  expect(input).toHaveValue('科学');
  expect(onSearchChange).toHaveBeenLastCalledWith('科学');
});

it('keeps composing when props change and synchronizes confirmed external search changes', () => {
  const onSearchChange = vi.fn();
  const view = render(<VideoLibrarySearchInput value="initial" label="Search" onSearchChange={onSearchChange} />);
  const input = screen.getByRole('searchbox');
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'か' } });
  view.rerender(<VideoLibrarySearchInput value="old response" label="Search" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('か');
  fireEvent.compositionEnd(input);
  expect(onSearchChange).toHaveBeenLastCalledWith('か');
  view.rerender(<VideoLibrarySearchInput value="か" label="Search" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('か');
  view.rerender(<VideoLibrarySearchInput value="back" label="Search" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('back');
});

it('preserves normal typing, deletion and clearing', () => {
  const onSearchChange = vi.fn();
  render(<VideoLibrarySearchInput value="" label="Search" onSearchChange={onSearchChange} />);
  const input = screen.getByRole('searchbox');
  for (const text of ['abc', 'ab', '']) {
    fireEvent.change(input, { target: { value: text } });
    expect(input).toHaveValue(text);
    expect(onSearchChange).toHaveBeenLastCalledWith(text);
  }
});
