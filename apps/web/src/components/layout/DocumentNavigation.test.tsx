import { fireEvent, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentNavigation } from './DocumentNavigation';

it('operates the shared static masthead without mounting React', async () => {
  const previousUrl = location.href;
  history.replaceState(null, '', '/en/pricing?source=header-test&interval=year&billing=cancel#plans');
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<DocumentNavigation path="/pricing" locale="en" search="?interval=year" />);
  host.insertAdjacentHTML('beforeend', '<fieldset data-pricing-interval><input type="radio" name="billing-interval" value="year" checked><input type="radio" name="billing-interval" value="month"></fieldset>');
  document.body.append(host);
  try {
    await import('../../public-document');
    const view = within(host);
    const localeLinks = () => view.getAllByRole<HTMLAnchorElement>('link', { name: /^(English|日本語)$/, hidden: true });
    expect(view.getAllByRole('link').some(link => new URL(link.getAttribute('href')!, location.origin).pathname === '/en/')).toBe(true);
    const menu = view.getByRole('button', { name: 'navigation.menu', expanded: false });
    const language = view.getByRole('button', { name: 'Language' });
    const menuPanel = document.getElementById(menu.getAttribute('aria-controls')!)!;
    const languagePanel = document.getElementById(language.getAttribute('aria-controls')!)!;
    expect(menuPanel.hidden).toBe(true);
    fireEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    expect(menuPanel.hidden).toBe(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menuPanel.hidden).toBe(true);
    expect(document.activeElement).toBe(menu);
    fireEvent.click(language);
    expect(languagePanel.hidden).toBe(false);
    fireEvent.mouseDown(document.body);
    expect(languagePanel.hidden).toBe(true);
    fireEvent.click(menu);
    // The backdrop shares the open menu button's name; pick the one that is not the toggle.
    fireEvent.click(view.getAllByRole('button', { name: 'navigation.closeMenu' }).find(button => button !== menu)!);
    expect(menuPanel.hidden).toBe(true);
    expect(document.activeElement).toBe(menu);
    fireEvent.click(language);
    fireEvent(window, new Event('pageshow'));
    expect(languagePanel.hidden).toBe(true);
    for (const link of localeLinks()) {
      expect(new URL(link.href).searchParams.get('interval')).toBe('year');
      expect(new URL(link.href).searchParams.get('source')).toBe('header-test');
      expect(new URL(link.href).searchParams.get('billing')).toBe('cancel');
      expect(new URL(link.href).hash).toBe('#plans');
    }
    const month = view.getAllByRole('radio')[1];
    fireEvent.click(month);
    fireEvent.change(month);
    for (const link of localeLinks()) {
      expect(new URL(link.href).searchParams.get('interval')).toBe('month');
      expect(new URL(link.href).searchParams.get('source')).toBe('header-test');
      expect(new URL(link.href).searchParams.get('billing')).toBe('cancel');
    }
    history.replaceState(null, '', '/en/pricing?source=history&interval=month#usage');
    fireEvent(window, new Event('popstate'));
    for (const link of localeLinks()) {
      expect(new URL(link.href).searchParams.get('source')).toBe('history');
      expect(new URL(link.href).hash).toBe('#usage');
    }
    history.replaceState(null, '', '/en/pricing?source=history&interval=month#details');
    fireEvent(window, new Event('hashchange'));
    for (const link of localeLinks()) expect(new URL(link.href).hash).toBe('#details');
    expect(view.getAllByRole('button', { hidden: true }).filter(button => button.getAttribute('aria-controls') === 'document-main-menu')).toHaveLength(1);
    expect(menuPanel.id).toBe('document-main-menu');
  } finally { host.remove(); history.replaceState(null, '', previousUrl); }
});

it('provides ordinary localized navigation links when scripts are disabled', () => {
  const markup = renderToStaticMarkup(<DocumentNavigation path="/pricing" locale="en" search="?interval=year" />);
  const fallback = markup.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1];
  expect(fallback).toBeDefined();
  expect(fallback).toContain('data-public-navigation-fallback');
  for (const target of ['/en/', '/en/pricing', '/en/guides', '/en/login', '/en/signup', '/pricing?interval=year']) {
    expect(fallback).toContain(`href="${target}"`);
  }
  expect(fallback).not.toMatch(/hidden|data-public-header-panel|data-public-logout/);
});
