'use client';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
export function LocalizedTime({ iso, locale, format }: { iso: string; locale: 'ja' | 'en'; format?: 'video' }) {
  const date = new Date(iso);
  const options: Intl.DateTimeFormatOptions = format === 'video'
    ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }
    : { timeZoneName: 'short' };
  const label = useSyncExternalStore(subscribe,
    () => date.toLocaleString(locale, options),
    () => date.toLocaleString(locale, { ...options, timeZone: 'UTC' }));
  return <time dateTime={iso}>{label}</time>;
}
