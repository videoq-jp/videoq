import type { ReactNode } from 'react';
export type CourseChatIslandProps = {
  subject: string; courseId: number; locale: 'ja' | 'en'; admitted: boolean; canManage: boolean;
  initialInput?: string;
  loading: ReactNode; failure: ReactNode;
  onVideoPlay: (id: number, time: string) => void; onComposerFocus: () => void;
};
