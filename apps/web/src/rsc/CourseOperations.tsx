'use client';
import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { courseOperationLock } from './course-operation-lock';
import type { CourseOperationLock } from './course-operation-lock';
const Context = createContext<{ scope: string; lock: CourseOperationLock } | null>(null);
const subscribeNothing = () => () => {};
const idle = () => null;
export function CourseOperations({ subject, courseId, locale, children }: { subject: string; courseId: number; locale: 'ja' | 'en'; children: ReactNode }) {
  const existing = useContext(Context), scope = JSON.stringify([subject, courseId, locale]);
  return existing?.scope === scope ? children : <CourseOperationsState key={scope} scope={scope}>{children}</CourseOperationsState>;
}
function CourseOperationsState({ scope, children }: { scope: string; children: ReactNode }) {
  const [lock] = useState(courseOperationLock);
  useLayoutEffect(() => { lock.start(); return () => lock.stop(); }, [lock]);
  return <Context value={{ scope, lock }}>{children}</Context>;
}
export function useCourseOperations() {
  const context = useContext(Context), lock = context?.lock;
  const operation = useSyncExternalStore(lock?.subscribe ?? subscribeNothing, lock?.snapshot ?? idle, idle);
  return { lock, operation };
}
