import type { ReactNode } from 'react';
import { VIEWER_PLAYER_FRAME_CLASS } from '@/components/layout/layoutTokens';

export function CoursePlayerPanelView({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
    <div className={`bg-black flex items-center justify-center ${VIEWER_PLAYER_FRAME_CLASS}`}>{children}</div>
  </div>;
}
