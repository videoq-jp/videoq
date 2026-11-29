'use client';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
export function LocalizedTime({ iso, locale }: { iso: string; locale: 'ja' | 'en' }) {
  const date = new Date(iso);
  const label = useSyncExternalStore(subscribe,
    () => date.toLocaleString(locale, { timeZoneName: 'short' }),
    () => date.toLocaleString(locale, { timeZone: 'UTC', timeZoneName: 'short' }));
  return <time dateTime={iso}>{label}</time>;
}
