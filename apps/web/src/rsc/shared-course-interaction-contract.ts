import type { ReactNode } from 'react';
import type { SharedCourseScope } from './shared-course-admission';
import type { SharedQaOutputTarget } from './shared-qa-presentation-contract';
export type SharedComposerHandoff = { subject: string | null; input?: string; send?: { id: string; question: string } };
export type SharedCourseInteractionProps = SharedCourseScope & {
  kind: 'chat' | 'qa'; snapshot: string; action: string;
  loading: ReactNode; failure: ReactNode; retry: ReactNode;
  handoff?: SharedComposerHandoff;
  onInitialSendAccepted?: (id: string) => void;
  onComposerMount?: (input: HTMLInputElement | null) => void;
  onOwnerChange?: (owner: string | null) => void;
  onComposerFocus: () => void; onVideoPlay: (id: number, time: string) => void;
  active: boolean; videoId?: number; videoTitle?: string;
  suggestedQuestions?: string[];
  qaOutput?: SharedQaOutputTarget;
};
