'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { loadCourseVideoMutation } from './course-video-mutation-loader';
import type { CourseOperationLock } from './course-operation-lock';

type Failure = { kind: 'remove' | 'reorder'; saved: boolean; error: unknown };
type Options = {
  subject: string; courseId: number; locale: 'ja' | 'en'; ids: readonly number[];
  operations?: CourseOperationLock; enabled: boolean; canManage: boolean; blocked?: boolean; reorderEnabled?: boolean;
  confirmRemove: (id: number) => Promise<boolean>; refresh: () => Promise<void>;
  onRemoved: (id: number) => void; onFailure?: (failure: Failure) => void;
};
type State = { scope: string; pending: boolean; removingId: number | null; optimistic: number[] | null; failure: Failure | null };
function initial(scope: string): State { return { scope, pending: false, removingId: null, optimistic: null, failure: null }; }

/** Membership writes share one lock and an owner/course lifetime, independent of media selection. */
export function useCourseVideoMembership(options: Options) {
  const scope = JSON.stringify([options.subject, options.courseId, options.locale]);
  const [state, setState] = useState(() => initial(scope));
  const current = state.scope === scope ? state : initial(scope);
  if (state.scope !== scope) setState(current);
  const owner = useRef({ scope, active: true });
  const latest = useRef(options);
  const operation = useRef<{ scope: string; controller: AbortController; release: (() => void) | null } | null>(null);
  useLayoutEffect(() => { latest.current = options; });
  useLayoutEffect(() => {
    owner.current = { scope, active: true };
    return () => {
      owner.current.active = false;
      if (operation.current?.scope === scope) { operation.current.controller.abort(); operation.current.release?.(); operation.current = null; }
    };
  }, [scope]);
  const present = new Set(options.ids);
  const retained = current.optimistic?.filter(id => present.has(id));
  const retainedSet = new Set(retained);
  const ids = retained ? [...retained, ...options.ids.filter(id => !retainedSet.has(id))] : [...options.ids];
  const alive = () => owner.current.active && owner.current.scope === scope;
  const allowed = () => alive() && latest.current.enabled && latest.current.canManage && !latest.current.blocked;
  const canReorder = () => allowed() && latest.current.reorderEnabled !== false;
  const owns = (id: number) => allowed() && latest.current.ids.includes(id);
  const fail = (failure: Failure) => {
    if (!alive()) return;
    setState(current => ({ ...current, failure })); latest.current.onFailure?.(failure);
  };
  const begin = (kind: 'remove' | 'reorder') => {
    if (!allowed() || operation.current) return null;
    const release = latest.current.operations?.acquire(kind);
    if (latest.current.operations && !release) return null;
    const request = { scope, controller: new AbortController(), release: release ?? null }; operation.current = request; return request;
  };
  const finish = (request: NonNullable<ReturnType<typeof begin>>) => {
    request.release?.();
    if (operation.current === request) operation.current = null;
    if (alive() && !request.controller.signal.aborted) setState(current => ({ ...current, pending: false, removingId: null }));
  };
  const remove = async (id: number) => {
    if (!owns(id)) return;
    const request = begin('remove'); if (!request) return;
    let saved = false;
    try {
      if (!await latest.current.confirmRemove(id) || !owns(id) || request.controller.signal.aborted) return;
      setState(current => ({ ...current, pending: true, removingId: id, failure: null }));
      const { saveCourseVideos } = await loadCourseVideoMutation();
      if (!owns(id) || request.controller.signal.aborted) return;
      await saveCourseVideos(options.courseId, { kind: 'remove', videoId: id }, options.locale, request.controller.signal);
      saved = true;
      if (!alive() || request.controller.signal.aborted) return;
      await latest.current.refresh();
      if (alive() && !request.controller.signal.aborted) latest.current.onRemoved(id);
    } catch (error) { if (!request.controller.signal.aborted) fail({ kind: 'remove', saved, error }); }
    finally { finish(request); }
  };
  const move = async (id: number, target: number) => {
    if (!owns(id) || !owns(target) || !canReorder() || id === target) return;
    const request = begin('reorder'); if (!request) return;
    const from = ids.indexOf(id), to = ids.indexOf(target);
    const next = [...ids]; next.splice(to, 0, ...next.splice(from, 1));
    const baseIds = [...latest.current.ids];
    const previous = current.optimistic;
    let saved = false;
    setState(current => ({ ...current, pending: true, failure: null, optimistic: next }));
    try {
      const { saveCourseVideos } = await loadCourseVideoMutation();
      if (!canReorder() || request.controller.signal.aborted) {
        if (alive()) setState(current => ({ ...current, optimistic: previous }));
        return;
      }
      const available = new Set(latest.current.ids);
      if (available.size !== baseIds.length || baseIds.some(id => !available.has(id))) throw new Error('Course membership changed before saving');
      await saveCourseVideos(options.courseId, { kind: 'reorder', videoIds: next }, options.locale, request.controller.signal);
      saved = true;
      if (!alive() || request.controller.signal.aborted) return;
      await latest.current.refresh();
      if (alive() && !request.controller.signal.aborted) setState(current => ({ ...current, optimistic: null }));
    } catch (error) {
      if (alive() && !request.controller.signal.aborted) {
        if (!saved) setState(current => ({ ...current, optimistic: previous }));
        fail({ kind: 'reorder', saved, error });
      }
    } finally { finish(request); }
  };
  return { ids, pending: current.pending, removingId: current.removingId, failure: current.failure, remove, move };
}
