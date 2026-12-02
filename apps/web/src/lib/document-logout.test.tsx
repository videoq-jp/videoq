import { fireEvent, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentNavigation } from '../components/layout/DocumentNavigation';
import { initializeDocumentLogout } from './document-logout';

it('preserves authenticated controls, prevents duplicate logout and permits retry', async () => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<DocumentNavigation path="/pricing" locale="en" authenticated admin />);
  document.body.append(host);
  const navigate = vi.fn();
  let finish!: (response: Response) => void;
  const request = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; })).mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', request);
  try {
    initializeDocumentLogout(host, navigate);
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-public-logout]')];
    const error = host.querySelector<HTMLElement>('[data-public-logout-error]')!;
    expect(buttons).toHaveLength(2);
    expect(host.querySelector('a[href="/en/admin"]')).not.toBeNull();
    expect(host.querySelector('a[href="/en/signup"]')).toBeNull();
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    expect(request).toHaveBeenCalledOnce();
    expect(buttons.every(button => button.disabled)).toBe(true);
    finish(new Response('{}', { status: 503 }));
    await waitFor(() => expect(error.hidden).toBe(false));
    expect(buttons.every(button => !button.disabled)).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(buttons[1]);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/en/login'));
    expect(error.hidden).toBe(true);
    expect(request).toHaveBeenLastCalledWith('/api/auth/sign-out', expect.objectContaining({ method: 'POST', credentials: 'include', body: '{}', signal: expect.any(AbortSignal) }));
    expect(JSON.parse(localStorage.getItem('better-auth.message')!).data.trigger).toBe('signout');
  } finally { host.remove(); vi.unstubAllGlobals(); localStorage.removeItem('better-auth.message'); }
});
