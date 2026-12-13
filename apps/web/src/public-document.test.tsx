import { fireEvent, within } from '@testing-library/react';

const analytics = vi.hoisted(() => ({ startLandingVisit: vi.fn(), trackLandingEvent: vi.fn() }));
vi.mock('./lib/landingAnalytics', () => analytics);

it('preserves saved locale and ordinary link navigation while recording only local CTA clicks', async () => {
  const previousLang = document.documentElement.lang;
  const previousLocale = localStorage.getItem('videoq.locale');
  const replace = vi.fn();
  const origin = location.origin;
  vi.stubGlobal('location', { origin, pathname: '/guides', search: '?source=locale', hash: '#questions', protocol: 'https:', replace });
  document.documentElement.lang = 'ja';
  localStorage.setItem('videoq.locale', 'en');
  const host = document.createElement('div');
  host.innerHTML = '<header><a href="/en/guides" data-public-locale="en">English</a></header><div data-landing-placement="mobile"><a href="/try"><span>Demo</span></a></div><footer><a href="/signup">Signup</a><a href="https://external.example/signup">External</a></footer>';
  // Observe the real document listener without asking JSDOM to perform navigation.
  host.addEventListener('click', event => event.preventDefault());
  document.body.append(host);
  try {
    await import('./public-document');
    expect(replace).toHaveBeenCalledExactlyOnceWith('/en/guides?source=locale#questions');
    expect(analytics.startLandingVisit).toHaveBeenCalledOnce();
    localStorage.removeItem('videoq.locale');
    fireEvent.click(within(host).getByRole('link', { name: 'English' }));
    expect(localStorage.getItem('videoq.locale')).toBe('en');
    expect(document.cookie).toContain('videoq.locale=en');
    fireEvent.click(within(host).getByText('Demo'));
    fireEvent.click(within(host).getByRole('link', { name: 'Signup' }));
    expect(analytics.trackLandingEvent.mock.calls).toEqual([['demo_open', 'mobile'], ['signup_click', 'footer']]);
    fireEvent.click(within(host).getByRole('link', { name: 'External' }));
    expect(analytics.trackLandingEvent).toHaveBeenCalledTimes(2);
    expect(replace).toHaveBeenCalledTimes(1);
  } finally {
    host.remove();
    document.documentElement.lang = previousLang;
    if (previousLocale === null) localStorage.removeItem('videoq.locale');
    else localStorage.setItem('videoq.locale', previousLocale);
    document.cookie = 'videoq.locale=; Path=/; Max-Age=0';
    vi.unstubAllGlobals();
  }
});
