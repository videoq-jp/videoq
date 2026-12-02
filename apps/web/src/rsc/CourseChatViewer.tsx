'use client';
import { type ReactNode } from 'react';
import { useCourseSelection } from './PreparedCourseSelection';
import { useCourseViewer } from './CourseViewer';
import { CourseChatViewerContext } from './course-chat-viewer-context';
/** Bind prepared chat to the same selection/player behavior as the original viewer. */
export function CourseChatViewer({ children }: { children: ReactNode }) {
  const selection = useCourseSelection(), viewer = useCourseViewer();
  return <CourseChatViewerContext value={{ onVideoPlay: (id, time) => { if (selection.enabled) { selection.playFromTime(id, time); viewer.revealPlayer(); } }, onComposerFocus: viewer.onComposerFocus }}>{children}</CourseChatViewerContext>;
}
