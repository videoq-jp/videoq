'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { PreparedCourseRow } from './CourseOrdering';
import type { loader } from './video-library-page-route';
export type SavedPage = Extract<Awaited<ReturnType<typeof loader>>['append'], { ok: true }>;
export type SavedLibrary = { count: number; rows: Record<number, ReactNode> };
export type SavedCourseRows = { owned: PreparedCourseRow[]; joined: PreparedCourseRow[] };
export type SavedCourses = { count: number; rows: Record<number, SavedCourseRows> };
function pageHistory<T extends { count: number }>(subject: string | null) {
  const entries = new Map<string, { saved: T; expires: number }>();
  return {
    read(key: string) {
      const entry = entries.get(key);
      return entry && entry.expires > Date.now() ? entry.saved : undefined;
    },
    save(key: string, saved: T) {
      const now = Date.now();
      for (const [key, entry] of entries) if (entry.expires <= now) entries.delete(key);
      if (subject && saved.count) entries.set(key, { saved, expires: now + 5 * 60 * 1000 });
      else entries.delete(key);
    },
  };
}
function libraryHistory(subject: string | null) {
  return { subject, library: pageHistory<SavedLibrary>(subject), courses: pageHistory<SavedCourses>(subject) };
}
const HistoryContext = createContext<ReturnType<typeof libraryHistory> | null>(null);
/** Document-local cache, discarded as soon as the root's verified owner changes. */
export function LibraryHistory({ subject, children }: { subject: string | null; children: ReactNode }) {
  const [history, setHistory] = useState(() => libraryHistory(subject));
  if (history.subject !== subject) setHistory(libraryHistory(subject));
  return <HistoryContext value={history}>{children}</HistoryContext>;
}
export function useLibraryHistory(subject: string) {
  const history = useContext(HistoryContext);
  return history?.subject === subject ? history.library : null;
}
export function useCourseHistory(subject: string) {
  const history = useContext(HistoryContext);
  return history?.subject === subject ? history.courses : null;
}
