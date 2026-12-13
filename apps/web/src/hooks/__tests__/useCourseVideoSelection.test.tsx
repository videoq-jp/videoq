import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useCourseVideoSelection } from '@/hooks/useCourseVideoSelection';

describe('course selection with server-owned video records', () => {
  it('keeps the initial automatic video across reordering and transient empty lists', () => {
    const { result, rerender } = renderHook(({ ids }) => useCourseVideoSelection('owner:42', ids), { initialProps: { ids: [7, 2] } });
    const lifetime = result.current.lifetime;
    expect(result.current.selectedVideoId).toBe(7);
    rerender({ ids: [2, 7] }); expect(result.current.selectedVideoId).toBe(7);
    rerender({ ids: [] }); expect(result.current.selectedVideoId).toBeNull();
    rerender({ ids: [2, 7] }); expect(result.current.selectedVideoId).toBe(7);
    rerender({ ids: [2, 9] }); expect(result.current.selectedVideoId).toBe(2);
    rerender({ ids: [9, 2] }); expect(result.current.selectedVideoId).toBe(2);
    expect(result.current.lifetime).toBe(lifetime);
  });

  it('selects the first arriving video after the initial load', () => {
    const { result, rerender } = renderHook(({ ids }) => useCourseVideoSelection('owner:42', ids), { initialProps: { ids: [] as number[] } });
    expect(result.current.selectedVideoId).toBeNull();
    rerender({ ids: [9, 7] }); expect(result.current.selectedVideoId).toBe(9);
    rerender({ ids: [7, 9] }); expect(result.current.selectedVideoId).toBe(9);
  });

  it('keeps a manual selection through refresh and falls back while that ID is absent', () => {
    const { result, rerender } = renderHook(({ ids }) => useCourseVideoSelection('owner:42', ids), { initialProps: { ids: [7, 2] } });
    act(() => result.current.selectVideo(2));
    rerender({ ids: [2, 7] }); expect(result.current.selectedVideoId).toBe(2);
    rerender({ ids: [7, 9] }); expect(result.current.selectedVideoId).toBe(7);
    rerender({ ids: [7, 2, 9] }); expect(result.current.selectedVideoId).toBe(2);
  });

  it('does not let a late removal clear a newer manual selection', () => {
    const { result } = renderHook(() => useCourseVideoSelection('owner:42', [7, 2, 9]));
    act(() => result.current.selectVideo(9));
    const finishRemoval = () => result.current.clearVideo(9);
    act(() => result.current.selectVideo(2));
    act(finishRemoval);
    expect(result.current.selectedVideoId).toBe(2);
  });

  it('clears the removed manual choice and restores the original automatic fallback', () => {
    const { result, rerender } = renderHook(({ ids }) => useCourseVideoSelection('owner:42', ids), { initialProps: { ids: [7, 2] } });
    act(() => result.current.selectVideo(2));
    act(() => result.current.clearVideo(2));
    expect(result.current.selectedVideoId).toBe(7);
    rerender({ ids: [2, 7] }); expect(result.current.selectedVideoId).toBe(7);
  });

  it.each(['owner:43', 'other:42'])('resets selection and rejects callbacks from the previous scope: %s', nextScope => {
    const { result, rerender } = renderHook(({ scope }) => useCourseVideoSelection(scope, [7, 2, 9]), { initialProps: { scope: 'owner:42' } });
    act(() => result.current.selectVideo(9));
    const oldSelect = result.current.selectVideo, oldClear = result.current.clearVideo;
    rerender({ scope: nextScope }); expect(result.current.selectedVideoId).toBe(7);
    act(() => result.current.selectVideo(2));
    act(() => { oldSelect(9); oldClear(2); });
    expect(result.current.selectedVideoId).toBe(2);
    rerender({ scope: 'owner:42' }); expect(result.current.selectedVideoId).toBe(7);
    act(() => { oldSelect(9); oldClear(7); });
    expect(result.current.selectedVideoId).toBe(7);
  });
});
