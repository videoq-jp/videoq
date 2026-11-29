import './styles/landing.css';
import { LANDING_PLACEMENTS } from './lib/landingEvents';
import { startLandingVisit, trackLandingEvent } from './lib/landingAnalytics';

if (/^\/(?:en\/)?pricing$/.test(location.pathname) || /^\/(?:en\/?)?$/.test(location.pathname) || /^\/(?:en\/)?guides(?:\/|$)/.test(location.pathname)) startLandingVisit();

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
  const placement = link.closest<HTMLElement>('[data-landing-placement]')?.dataset.landingPlacement;
  const cohort = LANDING_PLACEMENTS.find(value => value === placement) ?? (link.closest('header') ? 'header' : 'footer');
  if (/^\/(?:en\/)?try\/?$/.test(url.pathname)) trackLandingEvent('demo_open', cohort === 'mobile' ? 'mobile' : 'hero');
  if (/^\/(?:en\/)?signup\/?$/.test(url.pathname)) trackLandingEvent('signup_click', cohort);
});


for (const video of document.querySelectorAll<HTMLVideoElement>('video[data-public-demo]')) {
  const player = video.closest('.lp-film');
  const error = player?.querySelector<HTMLElement>('[data-public-video-error]');
  video.addEventListener('play', () => { if (error) error.hidden = true; trackLandingEvent('demo_engaged'); });
  video.addEventListener('ended', () => trackLandingEvent('demo_complete'));
  const showError = () => { if (error) error.hidden = false; };
  video.addEventListener('error', showError);
  if (video.error) showError();
  player?.querySelector('[data-public-video-retry]')?.addEventListener('click', () => {
    if (error) error.hidden = true;
    video.load();
  });
}
