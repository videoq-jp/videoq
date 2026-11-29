import { startLandingVisit, trackLandingEvent } from './lib/landingAnalytics';

if (/^\/(?:en\/)?guides(?:\/|$)/.test(location.pathname)) startLandingVisit();

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link) return;
  const locale = link.dataset.publicLocale;
  if (locale === 'ja' || locale === 'en') {
    try { localStorage.setItem('videoq.locale', locale); } catch { /* Navigation works without storage. */ }
  }
  const url = new URL(link.href);
  if (url.origin !== location.origin) return;
  if (/^\/(?:en\/)?try\/?$/.test(url.pathname)) trackLandingEvent('demo_open', 'hero');
  if (/^\/(?:en\/)?signup\/?$/.test(url.pathname)) trackLandingEvent('signup_click', link.closest('header') ? 'header' : 'footer');
});
