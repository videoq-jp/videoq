import { fireEvent } from '@testing-library/react';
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
    expect(host.querySelector('.site-header-logo')).not.toBeNull();
    const menu = host.querySelector<HTMLButtonElement>('[data-public-header-toggle="menu"]')!;
    const language = host.querySelector<HTMLButtonElement>('[data-public-header-toggle="language"]')!;
    const menuPanel = host.querySelector<HTMLElement>('[data-public-header-panel="menu"]')!;
    const languagePanel = host.querySelector<HTMLElement>('[data-public-header-panel="language"]')!;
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
    fireEvent.click(host.querySelector('[data-public-header-backdrop]')!);
    expect(menuPanel.hidden).toBe(true);
    expect(document.activeElement).toBe(menu);
    fireEvent.click(language);
    fireEvent(window, new Event('pageshow'));
    expect(languagePanel.hidden).toBe(true);
    for (const link of host.querySelectorAll<HTMLAnchorElement>('[data-public-locale]')) {
      expect(new URL(link.href).searchParams.get('interval')).toBe('year');
      expect(new URL(link.href).searchParams.get('source')).toBe('header-test');
      expect(new URL(link.href).searchParams.get('billing')).toBe('cancel');
      expect(new URL(link.href).hash).toBe('#plans');
    }
    fireEvent.click(host.querySelector('input[value="month"]')!);
    fireEvent.change(host.querySelector('input[value="month"]')!);
    for (const link of host.querySelectorAll<HTMLAnchorElement>('[data-public-locale]')) {
      expect(new URL(link.href).searchParams.get('interval')).toBe('month');
      expect(new URL(link.href).searchParams.get('source')).toBe('header-test');
      expect(new URL(link.href).searchParams.get('billing')).toBe('cancel');
    }
    history.replaceState(null, '', '/en/pricing?source=history&interval=month#usage');
    fireEvent(window, new Event('popstate'));
    for (const link of host.querySelectorAll<HTMLAnchorElement>('[data-public-locale]')) {
      expect(new URL(link.href).searchParams.get('source')).toBe('history');
      expect(new URL(link.href).hash).toBe('#usage');
    }
    history.replaceState(null, '', '/en/pricing?source=history&interval=month#details');
    fireEvent(window, new Event('hashchange'));
    for (const link of host.querySelectorAll<HTMLAnchorElement>('[data-public-locale]')) expect(new URL(link.href).hash).toBe('#details');
    expect(host.querySelectorAll('[aria-controls="document-main-menu"]')).toHaveLength(1);
    expect(host.querySelectorAll('#document-main-menu')).toHaveLength(1);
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
