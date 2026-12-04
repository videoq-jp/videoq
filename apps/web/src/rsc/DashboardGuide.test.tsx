import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DashboardGuide, DashboardGuideDismiss } from './DashboardGuide';
import { renderToStaticMarkup } from 'react-dom/server';

const key = (user: string) => `videoq:getting-started-dismissed:${user}`;
const view = (userId = 'member') => <DashboardGuide userId={userId} dismissLabel="Hide guide"><h2 id="getting-started-title">Getting started</h2><DashboardGuideDismiss><button>Hide guide</button></DashboardGuideDismiss><p>Server-rendered instructions</p></DashboardGuide>;
afterEach(() => { cleanup(); localStorage.removeItem(key('member')); localStorage.removeItem(key('admin')); vi.restoreAllMocks(); });

describe('dashboard guide preferences', () => {
  it('renders server instructions without reading browser-only preferences', () => {
    localStorage.setItem(key('member'), '1');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Browser storage read on server'); });
    const html = renderToStaticMarkup(view());
    expect(html).toContain('Server-rendered instructions');
    expect(html).toContain('id="getting-started-title"');
    expect(html).toContain('Hide guide');
  });

  it('retains the existing saved preference on remount without affecting another account', () => {
    const first = render(view());
    fireEvent.click(screen.getByRole('button', { name: 'Hide guide' }));
    expect(screen.queryByRole('heading', { name: 'Getting started' })).not.toBeInTheDocument();
    expect(localStorage.getItem(key('member'))).toBe('1');
    first.unmount();
    const next = render(view());
    expect(screen.queryByRole('heading', { name: 'Getting started' })).not.toBeInTheDocument();
    next.rerender(view('admin'));
    expect(screen.getByRole('heading', { name: 'Getting started' })).toBeVisible();
  });

  it('responds to dismissal from another tab', () => {
    render(view());
    localStorage.setItem(key('member'), '1');
    fireEvent(window, new StorageEvent('storage', { key: key('member'), newValue: '1' }));
    expect(screen.queryByText('Server-rendered instructions')).not.toBeInTheDocument();
  });

  it('keeps blocked-storage dismissal local to each account for the visit', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    const root = render(view());
    fireEvent.click(screen.getByRole('button', { name: 'Hide guide' }));
    root.rerender(view('admin'));
    expect(screen.getByRole('heading', { name: 'Getting started' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Hide guide' }));
    root.rerender(view());
    expect(screen.queryByText('Server-rendered instructions')).not.toBeInTheDocument();
    root.rerender(view('admin'));
    expect(screen.queryByText('Server-rendered instructions')).not.toBeInTheDocument();
  });
  it('returns focus to the visible registration action when library guidance is dismissed', () => {
    render(<><button data-library-action="upload">Register video</button><DashboardGuide userId="member" dismissLabel="Hide guide" focusReturnSelector='[data-library-action="upload"]'>
      <DashboardGuideDismiss><button>Hide guide</button></DashboardGuideDismiss>
    </DashboardGuide></>);
    const dismiss = screen.getByRole('button', { name: 'Hide guide' }); dismiss.focus();
    fireEvent.click(dismiss);
    expect(screen.getByRole('button', { name: 'Register video' })).toHaveFocus();
    expect(dismiss).not.toBeInTheDocument();
  });

});
