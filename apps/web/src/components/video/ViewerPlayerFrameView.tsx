import type { ReactNode } from 'react';

/** Shared viewer geometry. The caller owns media lifetime and collapse behavior. */
export function ViewerPlayerFrameView({ viewport, heading, toggle }: {
  viewport: ReactNode; heading: ReactNode; toggle: ReactNode;
}) {
  return <div className="min-w-0">
    {viewport}
    <div className="flex min-w-0 items-center gap-2 px-4 py-1 lg:px-8 lg:py-4">
      {heading}
      {toggle}
    </div>
  </div>;
}
