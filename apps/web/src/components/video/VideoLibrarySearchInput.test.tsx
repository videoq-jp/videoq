import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VideoLibrarySearchInput } from './VideoLibrarySearchInput';

afterEach(cleanup);
function ControlledSearch({ onSearchChange }: { onSearchChange: (text: string) => void }) {
  const [value, setValue] = useState('');
  return <VideoLibrarySearchInput value={value} aria-label="Search" type="search" onSearchChange={text => { setValue(text); onSearchChange(text); }} />;
}

it('keeps the IME draft visible without searching until composition ends', () => {
  const onSearchChange = vi.fn();
  render(<ControlledSearch onSearchChange={onSearchChange} />);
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
  const view = render(<VideoLibrarySearchInput value="initial" aria-label="Search" type="search" onSearchChange={onSearchChange} />);
  const input = screen.getByRole('searchbox');
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'か' } });
  view.rerender(<VideoLibrarySearchInput value="old response" aria-label="Search" type="search" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('か');
  fireEvent.compositionEnd(input);
  expect(onSearchChange).toHaveBeenLastCalledWith('か');
  view.rerender(<VideoLibrarySearchInput value="か" aria-label="Search" type="search" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('か');
  view.rerender(<VideoLibrarySearchInput value="back" aria-label="Search" type="search" onSearchChange={onSearchChange} />);
  expect(input).toHaveValue('back');
});

it('preserves normal typing, deletion and clearing', () => {
  const onSearchChange = vi.fn();
  render(<ControlledSearch onSearchChange={onSearchChange} />);
  const input = screen.getByRole('searchbox');
  for (const text of ['abc', 'ab', '']) {
    fireEvent.change(input, { target: { value: text } });
    expect(input).toHaveValue(text);
    expect(onSearchChange).toHaveBeenLastCalledWith(text);
  }
});
