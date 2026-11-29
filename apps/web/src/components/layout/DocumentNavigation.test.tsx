import { fireEvent } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentNavigation } from './DocumentNavigation';

it('operates the shared static masthead without mounting React', async () => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<DocumentNavigation path="/pricing" locale="en" search="?interval=yearly" />);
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
      expect(new URL(link.href).searchParams.get('interval')).toBe('yearly');
    }
    expect(host.querySelectorAll('[aria-controls="document-main-menu"]')).toHaveLength(1);
    expect(host.querySelectorAll('#document-main-menu')).toHaveLength(1);
  } finally { host.remove(); }
});
