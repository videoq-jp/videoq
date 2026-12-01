'use client';
import { createContext, useContext } from 'react';

export type SharedCourseScope = { slug: string; courseId: number; locale: 'ja' | 'en' };
export const SharedCourseAdmission = createContext<(SharedCourseScope & { ready: boolean; subscribePause: (pause: () => void) => () => void }) | null>(null);
export function useSharedCoursePause() { return useContext(SharedCourseAdmission)?.subscribePause; }

/** A public capability is not an authenticated user's admission. Fail closed. */
export function useSharedCourseAdmission(slug: string, courseId: number, locale: 'ja' | 'en') {
  const admission = useContext(SharedCourseAdmission);
  return !!admission?.ready && admission.slug === slug && admission.courseId === courseId && admission.locale === locale;
}
