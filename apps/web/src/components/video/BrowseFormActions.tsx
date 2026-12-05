import type { ReactNode } from 'react';

/** Keep confirmation first in reading order; cancellation sits to its left on desktop. */
export function BrowseFormActions({ inline, cancel, action, legacyClassName }: {
  inline: boolean; cancel: ReactNode; action: ReactNode; legacyClassName: string;
}) {
  return <div className={inline ? 'flex flex-col gap-3 sm:flex-row-reverse' : legacyClassName}>
    {inline ? <>{action}{cancel}</> : <>{cancel}{action}</>}
  </div>;
}
