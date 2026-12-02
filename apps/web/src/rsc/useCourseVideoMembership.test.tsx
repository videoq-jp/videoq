import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCourseVideoMembership } from './useCourseVideoMembership';
import { useCourseVideoSelection } from '../hooks/useCourseVideoSelection';
const { load, save } = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock('./course-video-mutation-loader', () => ({ loadCourseVideoMutation: load }));
beforeEach(() => { save.mockReset().mockResolvedValue(undefined); load.mockReset().mockImplementation(async () => ({ saveCourseVideos: save })); });
function options() { return { subject: 'member', courseId: 42, locale: 'ja' as 'ja' | 'en', ids: [1, 2, 3], enabled: true, canManage: true, blocked: false, reorderEnabled: true,
  confirmRemove: vi.fn(async (_id: number) => true), refresh: vi.fn(async () => {}), onRemoved: vi.fn(), onFailure: vi.fn() }; }
function deferred<T>() { let resolve!: (value: T) => void, reject!: (error: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }

describe('owner-scoped course video membership', () => {
  it('does not import transport before confirmation and holds one lock for removal and reordering', async () => {
    const confirmation = deferred<boolean>(), props = options(); props.confirmRemove.mockReturnValueOnce(confirmation.promise);
    const { result } = renderHook(() => useCourseVideoMembership(props));
    let removed!: Promise<void>;
    act(() => { removed = result.current.remove(2); });
    expect(props.confirmRemove).toHaveBeenCalledExactlyOnceWith(2); expect(load).not.toHaveBeenCalled(); expect(result.current.pending).toBe(false);
    await act(async () => { await result.current.remove(3); await result.current.move(3, 1); });
    expect(props.confirmRemove).toHaveBeenCalledTimes(1); expect(load).not.toHaveBeenCalled();
    await act(async () => { confirmation.resolve(false); await removed; });
    expect(save).not.toHaveBeenCalled(); expect(props.refresh).not.toHaveBeenCalled();
    await act(async () => { await result.current.remove(2); });
    expect(save.mock.calls[0].slice(0, 3)).toEqual([42, { kind: 'remove', videoId: 2 }, 'ja']);
    expect(props.refresh).toHaveBeenCalledTimes(1); expect(props.onRemoved).toHaveBeenCalledExactlyOnceWith(2);
  });

  it('exposes only the removing row while the save runs, permits media selection, and clears conditionally after refresh', async () => {
    const write = deferred<void>(); save.mockReturnValueOnce(write.promise);
    const props = options();
    const { result, rerender } = renderHook((current: typeof props) => {
      const selection = useCourseVideoSelection(JSON.stringify([current.subject, current.courseId]), current.ids);
      const membership = useCourseVideoMembership({ ...current, onRemoved: selection.clearVideo });
      return { selection, membership };
    }, { initialProps: props });
    act(() => result.current.selection.selectVideo(2));
    let removed!: Promise<void>; act(() => { removed = result.current.membership.remove(2); });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(result.current.membership.pending).toBe(true); expect(result.current.membership.removingId).toBe(2);
    act(() => result.current.selection.selectVideo(3));
    props.refresh.mockImplementationOnce(async () => { rerender({ ...props, ids: [1, 3] }); });
    await act(async () => { write.resolve(); await removed; });
    expect(result.current.selection.selectedVideoId).toBe(3); expect(result.current.membership.pending).toBe(false); expect(result.current.membership.removingId).toBeNull();
  });

  it('moves optimistically, blocks double writes and retains newer server membership', async () => {
    const write = deferred<void>(); save.mockReturnValueOnce(write.promise);
    const props = options(), { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let moved!: Promise<void>; act(() => { moved = result.current.move(3, 1); });
    expect(result.current.ids).toEqual([3, 1, 2]); expect(result.current.pending).toBe(true);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0].slice(0, 3)).toEqual([42, { kind: 'reorder', videoIds: [3, 1, 2] }, 'ja']);
    await act(async () => { await result.current.move(1, 3); await result.current.remove(2); });
    expect(save).toHaveBeenCalledTimes(1); expect(props.confirmRemove).not.toHaveBeenCalled();
    rerender({ ...props, ids: [3, 1, 2, 4] }); expect(result.current.ids).toEqual([3, 1, 2, 4]);
    await act(async () => { write.resolve(); await moved; });
    expect(result.current.ids).toEqual([3, 1, 2, 4]); expect(result.current.pending).toBe(false); expect(props.refresh).toHaveBeenCalledTimes(1);
  });

  it('rolls back a failed reorder without replacing newly received membership and allows a user retry', async () => {
    const write = deferred<void>(); save.mockReturnValueOnce(write.promise);
    const props = options(), { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let moved!: Promise<void>; act(() => { moved = result.current.move(3, 1); }); await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    rerender({ ...props, ids: [1, 2, 4] });
    await act(async () => { write.reject(new Error('Unavailable')); await moved; });
    expect(result.current.ids).toEqual([1, 2, 4]); expect(result.current.failure).toMatchObject({ kind: 'reorder', saved: false }); expect(props.refresh).not.toHaveBeenCalled();
    await act(async () => { await result.current.move(4, 1); }); expect(save).toHaveBeenCalledTimes(2); expect(result.current.failure).toBeNull();
  });

  it.each(['remove', 'reorder'] as const)('does not retry a successful %s write when the following read fails', async kind => {
    const props = options(); props.refresh.mockRejectedValueOnce(new Error('Read unavailable'));
    const { result } = renderHook(() => useCourseVideoMembership(props));
    await act(async () => { if (kind === 'remove') await result.current.remove(2); else await result.current.move(3, 1); });
    expect(save).toHaveBeenCalledTimes(1); expect(result.current.failure).toMatchObject({ kind, saved: true }); expect(result.current.pending).toBe(false);
    expect(props.onRemoved).not.toHaveBeenCalled(); if (kind === 'reorder') expect(result.current.ids).toEqual([3, 1, 2]);
  });

  it.each(['enabled', 'canManage', 'blocked'] as const)('rechecks %s after a pending confirmation', async flag => {
    const confirmation = deferred<boolean>(), props = options(); props.confirmRemove.mockReturnValueOnce(confirmation.promise);
    const { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let removed!: Promise<void>; act(() => { removed = result.current.remove(2); });
    rerender({ ...props, [flag]: flag === 'blocked' });
    await act(async () => { confirmation.resolve(true); await removed; });
    expect(load).not.toHaveBeenCalled(); expect(save).not.toHaveBeenCalled(); expect(props.onRemoved).not.toHaveBeenCalled();
  });

  it('rechecks membership after confirmation and never writes a video already removed by a fresh read', async () => {
    const confirmation = deferred<boolean>(), props = options(); props.confirmRemove.mockReturnValueOnce(confirmation.promise);
    const { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let removed!: Promise<void>; act(() => { removed = result.current.remove(2); }); rerender({ ...props, ids: [1, 3] });
    await act(async () => { confirmation.resolve(true); await removed; }); expect(save).not.toHaveBeenCalled();
  });

  it.each(['remove', 'reorder'] as const)('rechecks admission after the %s transport loads', async kind => {
    const module = deferred<{ saveCourseVideos: typeof save }>(); load.mockReturnValueOnce(module.promise);
    const props = options(), { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let done!: Promise<void>; act(() => { done = kind === 'remove' ? result.current.remove(2) : result.current.move(3, 1); });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1)); rerender({ ...props, enabled: false });
    await act(async () => { module.resolve({ saveCourseVideos: save }); await done; });
    expect(save).not.toHaveBeenCalled(); expect(result.current.pending).toBe(false); expect(result.current.ids).toEqual([1, 2, 3]);
  });

  it('does not overwrite changed membership with a reorder prepared before its transport loaded', async () => {
    const module = deferred<{ saveCourseVideos: typeof save }>(); load.mockReturnValueOnce(module.promise);
    const props = options(), { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let moved!: Promise<void>; act(() => { moved = result.current.move(3, 1); }); rerender({ ...props, ids: [1, 2, 4] });
    await act(async () => { module.resolve({ saveCourseVideos: save }); await moved; });
    expect(save).not.toHaveBeenCalled(); expect(result.current.ids).toEqual([1, 2, 4]); expect(result.current.failure).toMatchObject({ kind: 'reorder', saved: false });
  });

  it('blocks mobile reordering without blocking a confirmed removal', async () => {
    const props = { ...options(), reorderEnabled: false }, { result } = renderHook(() => useCourseVideoMembership(props));
    await act(async () => { await result.current.move(3, 1); }); expect(load).not.toHaveBeenCalled();
    await act(async () => { await result.current.remove(2); }); expect(save).toHaveBeenCalledTimes(1);
  });

  it.each(['owner', 'course', 'locale'] as const)('aborts old writes and discards their callbacks when %s changes', async changed => {
    const write = deferred<void>(); save.mockReturnValueOnce(write.promise);
    const props = options(), { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    const oldRemove = result.current.remove; let moved!: Promise<void>; act(() => { moved = result.current.move(3, 1); }); await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const signal = save.mock.calls[0][3] as AbortSignal;
    rerender({ ...props, ...(changed === 'owner' ? { subject: 'another' } : changed === 'course' ? { courseId: 43 } : { locale: 'en' as const }), ids: [4, 5] });
    expect(signal.aborted).toBe(true); expect(result.current.ids).toEqual([4, 5]); expect(result.current.pending).toBe(false);
    await act(async () => { write.resolve(); await moved; await oldRemove(2); });
    expect(save).toHaveBeenCalledTimes(1); expect(props.refresh).not.toHaveBeenCalled(); expect(props.onFailure).not.toHaveBeenCalled();
  });

  it('abandons an unmounted confirmation and ignores invalid target IDs', async () => {
    const confirmation = deferred<boolean>(), props = options(); props.confirmRemove.mockReturnValueOnce(confirmation.promise);
    const { result, unmount } = renderHook(() => useCourseVideoMembership(props));
    await act(async () => { await result.current.move(9, 1); await result.current.move(1, 9); await result.current.remove(9); }); expect(props.confirmRemove).not.toHaveBeenCalled();
    let removed!: Promise<void>; act(() => { removed = result.current.remove(2); }); unmount();
    await act(async () => { confirmation.resolve(true); await removed; }); expect(load).not.toHaveBeenCalled(); expect(props.refresh).not.toHaveBeenCalled();
  });
  it('does not honor an old confirmation even after the same account scope returns', async () => {
    const confirmation = deferred<boolean>(), props = options(); props.confirmRemove.mockReturnValueOnce(confirmation.promise);
    const { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let removed!: Promise<void>; act(() => { removed = result.current.remove(2); });
    rerender({ ...props, subject: 'another' }); rerender({ ...props });
    await act(async () => { confirmation.resolve(true); await removed; });
    expect(load).not.toHaveBeenCalled(); expect(props.onRemoved).not.toHaveBeenCalled();
    await act(async () => { await result.current.remove(2); }); expect(save).toHaveBeenCalledTimes(1);
  });

  it('cancels an uncommitted drag when the viewport becomes mobile while its transport loads', async () => {
    const module = deferred<{ saveCourseVideos: typeof save }>(); load.mockReturnValueOnce(module.promise);
    const props = options(), { result, rerender } = renderHook(useCourseVideoMembership, { initialProps: props });
    let moved!: Promise<void>; act(() => { moved = result.current.move(3, 1); });
    rerender({ ...props, reorderEnabled: false });
    await act(async () => { module.resolve({ saveCourseVideos: save }); await moved; });
    expect(save).not.toHaveBeenCalled(); expect(result.current.ids).toEqual([1, 2, 3]); expect(result.current.pending).toBe(false);
  });

});
