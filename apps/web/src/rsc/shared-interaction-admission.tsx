'use client';
import { createContext, useContext } from 'react';
import type { SharedCourseScope } from './shared-course-admission';
export type SharedInteractionScope = SharedCourseScope & { subject: string | null };
export const SharedInteractionAdmission = createContext<(SharedInteractionScope & { ready: boolean }) | null>(null);
export function useSharedInteractionAdmission(scope: SharedInteractionScope) {
  const value = useContext(SharedInteractionAdmission);
  return !!value?.ready && value.slug === scope.slug && value.courseId === scope.courseId && value.locale === scope.locale && value.subject === scope.subject;
}
