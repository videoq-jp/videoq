import type { ReactNode } from 'react';

export function CoursePlayerPanelView({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
    <div className="w-full aspect-video max-h-[clamp(4rem,calc(100dvh-27rem),28dvh)] bg-black flex items-center justify-center lg:max-h-[72dvh]">{children}</div>
  </div>;
}
