'use client';
import { useEffect } from 'react';
import { Link, useNavigate, type LinkProps } from 'react-router';

/** Server-rendered text/children use the app router without importing AppRoot. */
export function ApplicationLink(props: LinkProps) { return <Link {...props} discover="none" prefetch="none" />; }

export function rememberLocale(locale: 'ja' | 'en') {
  try { localStorage.setItem('videoq.locale', locale); } catch { /* URL still selects the language */ }
  document.cookie = `videoq.locale=${locale}; Path=/; SameSite=Lax; Max-Age=31536000${location.protocol === 'https:' ? '; Secure' : ''}`;
}

export function LanguageLink({ locale, ...props }: LinkProps & { locale: 'ja' | 'en' }) {
  return <Link {...props} discover="render" prefetch="none" onClick={() => { rememberLocale(locale); }} />;
}

/** Bridge existing explicit localStorage preferences to a server-readable cookie. */
export function HomeLocalePreference({ locale, path = '/' }: { locale: 'ja' | 'en'; path?: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    try {
      if (locale === 'ja' && localStorage.getItem('videoq.locale') === 'en') {
        rememberLocale('en');
        void navigate((path === '/' ? '/en/' : `/en${path}`) + location.search + location.hash, { replace: true });
      }
    } catch { /* unavailable storage does not hide the rendered dashboard */ }
  }, [locale, navigate, path]);
  return null;
}
