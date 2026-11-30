'use client';
import { createContext, useContext } from 'react';
export const CourseChatViewerContext = createContext<{ onVideoPlay: (id: number, time: string) => void; onComposerFocus: () => void } | null>(null);
export function useCourseChatViewer() { return useContext(CourseChatViewerContext); }
