import { initializeDocumentLogout } from './lib/document-logout';
import { LANDING_PLACEMENTS } from './lib/landingEvents';
import { startLandingVisit, trackLandingEvent } from './lib/landingAnalytics';
import { initPricing } from './pricing-island-dom';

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
  const player = video.closest('.lp-film')!;
  const error = player.querySelector<HTMLElement>('[data-public-video-error]')!;
  const blocked = player.querySelector<HTMLElement>('[data-public-video-blocked]')!;
  const play = player.querySelector<HTMLElement>('[data-public-video-play]')!;
  let attempt = 0;
  play.addEventListener('click', () => {
    blocked.hidden = true;
    const current = ++attempt;
    void video.play().catch(() => {
      if (current !== attempt) return;
      blocked.hidden = !error.hidden;
      play.hidden = true;
      video.controls = true;
    });
  });
  video.addEventListener('play', () => { play.hidden = true; blocked.hidden = true; video.controls = true; trackLandingEvent('demo_engaged'); });
  video.addEventListener('ended', () => trackLandingEvent('demo_complete'));
  const showError = () => { error.hidden = false; blocked.hidden = true; play.hidden = true; };
  video.addEventListener('error', showError);
  if (video.error) showError();
  player.querySelector('[data-public-video-retry]')?.addEventListener('click', () => {
    attempt++;
    error.hidden = true; blocked.hidden = true; play.hidden = false; video.controls = false;
    video.load();
  });
}


const syncLocaleLinks = () => {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-public-locale]')) {
    link.search = location.search; link.hash = location.hash;
  }
};

const intervals = document.querySelector<HTMLFieldSetElement>('[data-pricing-interval]');
if (intervals) {
  const syncLinks = (interval: string) => {
    const url = new URL(location.href);
    url.searchParams.set('interval', interval);
    history.replaceState(history.state, '', url);
    syncLocaleLinks();
  };
  intervals.addEventListener('change', event => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'billing-interval') syncLinks(event.target.value);
  });
  // Native radio selection, prices and purchase inputs work without this URL aid. The default
  // (monthly, no ?interval) leaves the URL as the visitor wrote it.
  window.addEventListener('pageshow', () => {
    const selected = intervals.querySelector<HTMLInputElement>('input[name="billing-interval"]:checked');
    if (selected && (selected.value !== 'month' || new URL(location.href).searchParams.has('interval'))) syncLinks(selected.value);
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

// The public masthead shares its markup/styles with the application, without hydration.
const header = document.querySelector<HTMLElement>('[data-public-header]');
if (header) {
  const buttons = { menu: header.querySelector<HTMLButtonElement>('[data-public-header-toggle="menu"]')!, language: header.querySelector<HTMLButtonElement>('[data-public-header-toggle="language"]')! };
  const panels = { menu: header.querySelector<HTMLElement>('[data-public-header-panel="menu"]')!, language: header.querySelector<HTMLElement>('[data-public-header-panel="language"]')! };
  const backdrop = header.querySelector<HTMLElement>('[data-public-header-backdrop]')!;
  const setOpen = (kind: 'menu' | 'language', open: boolean) => {
    buttons[kind].setAttribute('aria-expanded', String(open));
    panels[kind].hidden = !open;
    if (kind === 'menu') {
      backdrop.hidden = !open;
      header.querySelector<HTMLElement>('[data-public-menu-closed]')!.hidden = open;
      header.querySelector<HTMLElement>('[data-public-menu-open]')!.hidden = !open;
    } else header.querySelector('[data-slot="language-selector-arrow-icon"]')?.classList.toggle('rotate-180', open);
  };
  for (const kind of ['menu', 'language'] as const) buttons[kind].addEventListener('click', () => setOpen(kind, panels[kind].hidden !== false));
  backdrop.addEventListener('click', () => { setOpen('menu', false); buttons.menu.focus(); });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const active = !panels.menu.hidden ? 'menu' : !panels.language.hidden ? 'language' : null;
    setOpen('menu', false); setOpen('language', false);
    if (active) buttons[active].focus();
  });
  document.addEventListener('mousedown', event => {
    if (event.target instanceof Node && !header.querySelector('[data-public-language-root]')?.contains(event.target)) setOpen('language', false);
  });
  window.addEventListener('pageshow', () => { setOpen('menu', false); setOpen('language', false); });
  const resize = () => document.documentElement.style.setProperty('--app-header-offset', `${Math.ceil(header.querySelector('header')!.getBoundingClientRect().height)}px`);
  resize(); window.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(header.querySelector('header')!);
}

initializeDocumentLogout(document);
initPricing(document);

syncLocaleLinks();
for (const event of ['hashchange', 'popstate', 'pageshow']) window.addEventListener(event, syncLocaleLinks);
