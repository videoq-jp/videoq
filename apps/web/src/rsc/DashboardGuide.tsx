'use client';
import { useState, useSyncExternalStore, type ReactNode } from 'react';

const eventName = 'videoq:guide-dismissed';
const subscribe = (listener: () => void) => {
  window.addEventListener('storage', listener);
  window.addEventListener(eventName, listener);
  return () => { window.removeEventListener('storage', listener); window.removeEventListener(eventName, listener); };
};

export function DashboardGuide({ userId, dismissLabel, children }: { userId: string; dismissLabel: string; children: ReactNode }) {
  const key = `videoq:getting-started-dismissed:${userId}`;
  const dismissed = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  }, () => false);
  const [dismissedHere, setDismissedHere] = useState<ReadonlySet<string>>(() => new Set());
  if (dismissed || dismissedHere.has(key)) return null;
  return <section aria-labelledby="getting-started-title" className="mb-12">
    <button className="mb-4 underline" type="button" onClick={() => {
      try { localStorage.setItem(key, '1'); window.dispatchEvent(new Event(eventName)); } catch { /* visit-local state still works */ }
      setDismissedHere(current => new Set(current).add(key));
    }}>{dismissLabel}</button>
    {children}
  </section>;
}
