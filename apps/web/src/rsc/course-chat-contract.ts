import type { ReactNode } from 'react';
export type CourseChatIslandProps = {
  subject: string; courseId: number; locale: 'ja' | 'en'; admitted: boolean; canManage: boolean;
  initialInput?: string;
  initialTab?: 'chat' | 'history';
  initialSend?: { id: string; question: string };
  onInitialSendAccepted?: (id: string) => void;
  onComposerMount?: (input: HTMLInputElement | null) => void;
  loading: ReactNode; failure: ReactNode;
  onVideoPlay: (id: number, time: string) => void; onComposerFocus: () => void;
};
