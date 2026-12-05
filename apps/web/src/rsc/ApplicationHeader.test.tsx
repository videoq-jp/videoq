import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ServerAppShell } from './ServerAppShell';
import type { TFunction } from 'i18next';
vi.unmock('react-router');
function mount() {
  const dictionary: Record<string, string> = { 'navigation.menu': 'Menu', 'navigation.closeMenu': 'Close menu', 'navigation.logout': 'Logout', 'navigation.videoLibrary': 'Library' };
  const t = ((key: string) => dictionary[key] ?? key) as TFunction;
  const header = <ServerAppShell locale="en" path="/videos" search="?q=lecture" t={t} admin={false}><p>Contents</p><button>Continue browsing</button></ServerAppShell>;

  const router = createMemoryRouter([{ path: '*', element: header }], { initialEntries: ['/en/videos?q=lecture#results'] });
  render(<RouterProvider router={router} />); return router;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe('server application masthead controls', () => {
  it('closes browse language choices on focus exit while preserving the new focus', () => {
    mount();
    const trigger = screen.getByRole('button', { name: 'Language' });
    fireEvent.click(trigger);
    act(() => screen.getByRole('link', { name: '日本語' }).focus());
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const outside = screen.getByRole('button', { name: 'Continue browsing' });
    act(() => outside.focus());
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(outside).toHaveFocus();
  });

  it('closes the browse overlay when focus moves into the page and preserves that focus', () => {
    mount(); const menu = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(menu); expect(menu).toHaveAttribute('aria-expanded', 'true');
    const outside = screen.getByRole('button', { name: 'Continue browsing' });
    act(() => outside.focus());
    expect(menu).toHaveAttribute('aria-expanded', 'false'); expect(outside).toHaveFocus();
  });

  it('dismisses the browse menu when a header search changes only the query', async () => {
    const router = mount(); const menu = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(menu); expect(menu).toHaveAttribute('aria-expanded', 'true');
    await act(() => router.navigate('/en/videos?q=changed'));
    expect(menu).toHaveAttribute('aria-expanded', 'false');
  });
  it('retains the original menu, outside dismissal, Escape and focus return', () => {
    mount(); const menu = screen.getByRole('button', { name: 'Menu' });
    fireEvent.click(menu); expect(menu).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('button', { name: 'Logout' })).toHaveLength(2);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menu).toHaveFocus(); expect(menu).toHaveAttribute('aria-expanded', 'false');
    const language = screen.getByRole('button', { name: 'Language' });
    fireEvent.click(language); expect(screen.getByRole('link', { name: '日本語' })).toBeVisible();
    fireEvent.mouseDown(document.body); expect(language).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(language); fireEvent.keyDown(document, { key: 'Escape' }); expect(language).toHaveFocus();
  });
  it('keeps search and fragment when switching language, remembers preference and closes menus', async () => {
    const router = mount(); fireEvent.click(screen.getByRole('button', { name: 'Language' }));
    fireEvent.click(screen.getByRole('link', { name: '日本語' }));
    await waitFor(() => expect(router.state.location).toMatchObject({ pathname: '/videos', search: '?q=lecture', hash: '#results' }));
    expect(localStorage.getItem('videoq.locale')).toBe('ja');
    expect(screen.getByRole('button', { name: 'Language' })).toHaveAttribute('aria-expanded', 'false');
  });
});
