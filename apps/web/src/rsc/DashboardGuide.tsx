'use client';
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode, cloneElement, type ReactElement, type ComponentProps } from 'react';

const GuideContext = createContext<{ label: string; dismiss: () => void } | null>(null);

const eventName = 'videoq:guide-dismissed';
const subscribe = (listener: () => void) => {
  window.addEventListener('storage', listener);
  window.addEventListener(eventName, listener);
  return () => { window.removeEventListener('storage', listener); window.removeEventListener(eventName, listener); };
};

export function DashboardGuide({ userId, dismissLabel, children, focusReturnSelector }: { userId: string; dismissLabel: string; children: ReactNode; focusReturnSelector?: string }) {
  const key = `videoq:getting-started-dismissed:${userId}`;
  const dismissed = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  }, () => false);
  const [dismissedHere, setDismissedHere] = useState<ReadonlySet<string>>(() => new Set());
  if (dismissed || dismissedHere.has(key)) return null;
  return <GuideContext value={{ label: dismissLabel, dismiss: () => {
      try { localStorage.setItem(key, '1'); window.dispatchEvent(new Event(eventName)); } catch { /* visit-local state still works */ }
      setDismissedHere(current => new Set(current).add(key));
      if (focusReturnSelector) document.querySelector<HTMLElement>(focusReturnSelector)?.focus();
    } }}><div className="contents">{children}</div></GuideContext>;
}

export function DashboardGuideDismiss({ children }: { children: ReactElement<ComponentProps<'button'>> }) {
  const guide = useContext(GuideContext);
  if (!guide) throw new Error('Missing guide controls');
  return cloneElement(children, { onClick: guide.dismiss });
}
