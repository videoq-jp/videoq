'use client';
import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { SharedQaOutputTarget } from './shared-qa-presentation-contract';

export const SharedQaOutputContext = createContext<SharedQaOutputTarget | undefined>(undefined);
/** Only the admitted controller publishes content; loading/error paths publish safe fallbacks. */
export function SharedQaPresentation({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const target = useContext(SharedQaOutputContext), lease = useRef({ epoch: 0 });
  useLayoutEffect(() => {
    if (!target) return;
    const lifetime = lease.current, epoch = ++lifetime.epoch;
    const output = { view: children, current: () => enabled && lifetime.epoch === epoch };
    target(output);
    return () => {
      lifetime.epoch++;
      target(current => current === output ? null : current);
    };
  }, [target, children, enabled]);
  return target ? null : children;
}
