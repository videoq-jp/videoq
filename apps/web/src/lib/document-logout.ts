/** Public HTML pages reuse the existing sign-out protocol without auth/query hydration. */
export function initializeDocumentLogout(root: ParentNode, navigate = (target: string) => location.replace(target)) {
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-public-logout]')];
  const error = root.querySelector<HTMLElement>('[data-public-logout-error]');
  let pending = false;
  for (const button of buttons) button.addEventListener('click', () => {
    if (pending) return;
    pending = true;
    for (const control of buttons) control.disabled = true;
    if (error) error.hidden = true;
    void (async () => {
      try {
        const response = await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error('Logout unavailable');
        try { localStorage.setItem('better-auth.message', JSON.stringify({ event: 'session', data: { trigger: 'signout' }, timestamp: Date.now() / 1000 })); } catch { /* Other tabs recheck on focus. */ }
        navigate(button.dataset.publicLogout!);
      } catch {
        pending = false;
        for (const control of buttons) control.disabled = false;
        if (error) error.hidden = false;
      }
    })();
  });
}
