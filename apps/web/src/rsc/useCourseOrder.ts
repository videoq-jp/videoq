'use client';
import { useEffect, useRef, useState } from 'react';

/** One owner per mounted controller; the parent keys it by verified subject. */
export function useCourseOrder(ownedIds: number[], locale: 'ja' | 'en', refresh: () => Promise<void>) {
  const [optimistic, setOptimistic] = useState<number[] | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(true);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; operation.current?.abort(); };
  }, []);
  const present = new Set(ownedIds);
  const retained = optimistic?.filter(id => present.has(id));
  const retainedSet = new Set(retained);
  const ids = retained ? [...retained, ...ownedIds.filter(id => !retainedSet.has(id))] : ownedIds;
  const move = async (id: number, targetId: number) => {
    if (operation.current || id === targetId) return;
    const from = ids.indexOf(id), to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...ids]; next.splice(to, 0, ...next.splice(from, 1));
    const previous = optimistic;
    const controller = new AbortController(); operation.current = controller;
    setPending(true); setFailed(false); setOptimistic(next);
    let saved = false;
    try {
      const { reorderCourseIds } = await import('./course-order-mutation');
      if (!active.current || controller.signal.aborted) return;
      await reorderCourseIds(next, locale, controller.signal);
      saved = true;
      if (!active.current || controller.signal.aborted) return;
      await refresh();
      if (active.current && !controller.signal.aborted) setOptimistic(null);
    } catch {
      if (active.current && !controller.signal.aborted) { if (!saved) setOptimistic(previous); setFailed(true); }
    } finally {
      if (operation.current === controller) operation.current = null;
      if (active.current && !controller.signal.aborted) setPending(false);
    }
  };
  return { ids, pending, failed, move };
}
