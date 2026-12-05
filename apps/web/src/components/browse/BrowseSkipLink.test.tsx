import { fireEvent, render, screen } from '@testing-library/react';
import { BrowseSkipLink } from './BrowseSkipLink';

function fixture(withMain = true) {
  const prevented: boolean[] = [];
  render(<div onClick={event => {
    prevented.push(event.defaultPrevented);
    // Observe the component's navigation decision without changing jsdom's URL.
    event.preventDefault();
  }}>
    <BrowseSkipLink label="Skip to content" />
    {withMain && <main id="browse-main" tabIndex={-1}>Library</main>}
  </div>);
  const main = screen.queryByRole('main');
  if (main) main.scrollIntoView = vi.fn();
  return prevented;
}

it('moves focus to the library while keeping the existing URL', () => {
  const prevented = fixture();
  const originalUrl = window.location.href;
  fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }));
  expect(screen.getByRole('main')).toHaveFocus();
  expect(screen.getByRole('main').scrollIntoView).toHaveBeenCalled();
  expect(prevented).toEqual([true]);
  expect(window.location.href).toBe(originalUrl);
});

it.each(['ctrlKey', 'metaKey', 'shiftKey', 'altKey'])('preserves native navigation for %s', modifier => {
  const prevented = fixture();
  fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }), { [modifier]: true });
  expect(prevented).toEqual([false]);
  expect(screen.getByRole('main')).not.toHaveFocus();
});

it('keeps the anchor fallback when the destination is not mounted', () => {
  const prevented = fixture(false);
  const link = screen.getByRole('link', { name: 'Skip to content' });
  fireEvent.click(link);
  expect(link).toHaveAttribute('href', '#browse-main');
  expect(prevented).toEqual([false]);
});
