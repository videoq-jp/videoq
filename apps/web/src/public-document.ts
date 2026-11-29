import { LANDING_PLACEMENTS } from './lib/landingEvents';
import { startLandingVisit, trackLandingEvent } from './lib/landingAnalytics';

// Preserve the existing saved-language behavior without hydrating the document.
try {
  if (document.documentElement.lang === 'ja' && localStorage.getItem('videoq.locale') === 'en') {
    location.replace(`/en${location.pathname}${location.search}${location.hash}`);
  }
} catch { /* The URL remains authoritative when storage is unavailable. */ }

if (/^\/(?:en\/)?pricing$/.test(location.pathname) || /^\/(?:en\/?)?$/.test(location.pathname) || /^\/(?:en\/)?guides(?:\/|$)/.test(location.pathname)) startLandingVisit();

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link) return;
  const locale = link.dataset.publicLocale;
  if (locale === 'ja' || locale === 'en') {
    try { localStorage.setItem('videoq.locale', locale); } catch { /* Navigation works without storage. */ }
    document.cookie = `videoq.locale=${locale}; Path=/; SameSite=Lax; Max-Age=31536000${location.protocol === 'https:' ? '; Secure' : ''}`;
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


const intervals = document.querySelector<HTMLFieldSetElement>('[data-pricing-interval]');
if (intervals) {
  const syncLinks = (interval: string) => {
    const url = new URL(location.href);
    url.searchParams.set('interval', interval);
    history.replaceState(history.state, '', url);
    for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-public-locale]')) {
      const target = new URL(link.href);
      target.searchParams.set('interval', interval);
      link.href = target.href;
    }
  };
  intervals.addEventListener('change', event => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'billing-interval') syncLinks(event.target.value);
  });
  // Native radio selection, prices and purchase inputs work without this URL aid.
  window.addEventListener('pageshow', () => {
    const selected = intervals.querySelector<HTMLInputElement>('input[name="billing-interval"]:checked');
    if (selected) syncLinks(selected.value);
  });
}

// Preserve the existing audience buttons and single visible detail panel.
const useOptions = document.querySelector('[data-public-use-options]');
useOptions?.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest<HTMLButtonElement>('button[data-public-use]');
  if (!button || !useOptions.contains(button)) return;
  const selected = button.dataset.publicUse;
  for (const option of useOptions.querySelectorAll<HTMLButtonElement>('button[data-public-use]')) {
    option.setAttribute('aria-pressed', String(option === button));
  }
  for (const panel of document.querySelectorAll<HTMLElement>('[data-public-use-panel]')) {
    panel.hidden = panel.dataset.publicUsePanel !== selected;
  }
});
