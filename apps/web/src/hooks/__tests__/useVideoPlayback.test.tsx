import { act, renderHook } from '@testing-library/react';
import type { VideoInCourse } from '@videoq/trpc';
import { useVideoPlayback } from '@/hooks/useVideoPlayback';

function video(id: number, source_type: VideoInCourse['source_type'] = 'uploaded') {
  return { id, source_type };
}

function player() {
  const element = document.createElement('video');
  vi.spyOn(element, 'play').mockResolvedValue();
  vi.spyOn(element, 'pause').mockImplementation(() => {});
  return element;
}

describe('useVideoPlayback', () => {
  afterEach(() => vi.restoreAllMocks());

  it('waits for the requested video and consumes its pending seek only once', () => {
    const onVideoSelect = vi.fn();
    const { result, rerender } = renderHook(({ selectedVideo }) => useVideoPlayback({
      selectedVideo, onVideoSelect,
    }), { initialProps: { selectedVideo: video(1) } });
    const previous = player();
    const target = player();
    result.current.videoRef.current = previous;

    act(() => result.current.handleVideoPlayFromTime(2, '00:02:00,250'));
    act(() => result.current.handleVideoCanPlay());
    expect(previous.currentTime).toBe(0);
    expect(previous.play).not.toHaveBeenCalled();
    expect(onVideoSelect).toHaveBeenCalledExactlyOnceWith(2);

    rerender({ selectedVideo: video(2) });
    result.current.videoRef.current = target;
    act(() => result.current.handleVideoCanPlay());
    expect(target.currentTime).toBe(120.25);
    target.currentTime = 125;
    act(() => result.current.handleVideoCanPlay());
    expect(target.currentTime).toBe(125);
    expect(target.play).toHaveBeenCalledTimes(1);
  });

  it('does not apply a YouTube citation time to a different selected video', () => {
    const { result, rerender } = renderHook(({ selectedVideo }) => useVideoPlayback({
      selectedVideo, onVideoSelect: vi.fn(),
    }), { initialProps: { selectedVideo: video(1, 'youtube') } });

    act(() => result.current.handleVideoPlayFromTime(1, '00:02:00'));
    expect(result.current.youtubeStartSeconds).toBe(120);
    rerender({ selectedVideo: video(2, 'youtube') });
    expect(result.current.youtubeStartSeconds).toBeNull();
  });

  it('seeks the current file directly and tolerates blocked automatic playback', async () => {
    const onVideoSelect = vi.fn();
    const onMobileSwitch = vi.fn();
    const { result } = renderHook(() => useVideoPlayback({
      selectedVideo: video(1), onVideoSelect, onMobileSwitch,
    }));
    const element = player();
    vi.mocked(element.play).mockRejectedValue(new DOMException('Autoplay blocked', 'NotAllowedError'));
    result.current.videoRef.current = element;

    await act(async () => result.current.handleVideoPlayFromTime(1, '00:01:30.750'));
    expect(element.currentTime).toBe(90.75);
    expect(onVideoSelect).not.toHaveBeenCalled();
    expect(onMobileSwitch).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending citation when the user chooses a video manually', () => {
    const { result, rerender } = renderHook(({ selectedVideo }) => useVideoPlayback({
      selectedVideo, onVideoSelect: vi.fn(),
    }), { initialProps: { selectedVideo: video(1) } });
    const element = player();
    act(() => result.current.handleVideoPlayFromTime(2, '00:02:00'));
    act(() => result.current.handleVideoSelect(3));
    rerender({ selectedVideo: video(3) });
    result.current.videoRef.current = element;
    act(() => result.current.handleVideoCanPlay());
    act(() => result.current.handleVideoSelect(2));
    rerender({ selectedVideo: video(2) });
    act(() => result.current.handleVideoCanPlay());
    expect(element.currentTime).toBe(0);
    expect(element.play).not.toHaveBeenCalled();
  });
  it('discards a pending file seek when the selection lifetime changes', () => {
    const { result, rerender } = renderHook(({ scope, selectedVideo }) => useVideoPlayback({
      scope, selectedVideo, onVideoSelect: vi.fn(),
    }), { initialProps: { scope: {}, selectedVideo: video(1) } });
    act(() => result.current.handleVideoPlayFromTime(2, '00:02:00'));
    rerender({ scope: {}, selectedVideo: video(2) });
    const element = player(); result.current.videoRef.current = element;
    act(() => result.current.handleVideoCanPlay());
    expect(element.currentTime).toBe(0); expect(element.play).not.toHaveBeenCalled();
  });

  it('does not restore a previous YouTube target when returning to an equivalent course', () => {
    const { result, rerender } = renderHook(({ scope }) => useVideoPlayback({
      scope, selectedVideo: video(1, 'youtube'), onVideoSelect: vi.fn(),
    }), { initialProps: { scope: { course: 42 } } });
    act(() => result.current.handleVideoPlayFromTime(1, '00:02:00'));
    expect(result.current.youtubeStartSeconds).toBe(120);
    rerender({ scope: { course: 43 } }); expect(result.current.youtubeStartSeconds).toBeNull();
    rerender({ scope: { course: 42 } }); expect(result.current.youtubeStartSeconds).toBeNull();
  });

  it('ignores a previous scope callback even when its old selected ID matches the request', () => {
    const onVideoSelect = vi.fn();
    const { result, rerender } = renderHook(({ scope, selectedVideo }) => useVideoPlayback({ scope, selectedVideo, onVideoSelect }), {
      initialProps: { scope: {}, selectedVideo: video(1) },
    });
    const oldPlay = result.current.handleVideoPlayFromTime, oldSelect = result.current.handleVideoSelect;
    rerender({ scope: {}, selectedVideo: video(2) });
    const element = player(); result.current.videoRef.current = element;
    act(() => { oldPlay(1, '00:02:00'); oldSelect(1); });
    expect(element.currentTime).toBe(0); expect(element.play).not.toHaveBeenCalled();
    expect(onVideoSelect).not.toHaveBeenCalled();
  });

  it('ignores playback callbacks after their owner unmounts', () => {
    const onVideoSelect = vi.fn();
    const { result, unmount } = renderHook(() => useVideoPlayback({ selectedVideo: video(1), onVideoSelect }));
    const oldPlay = result.current.handleVideoPlayFromTime, oldSelect = result.current.handleVideoSelect;
    unmount();
    act(() => { oldPlay(2, '00:02:00'); oldSelect(2); });
    expect(onVideoSelect).not.toHaveBeenCalled();
  });

  it('uses the committed selected ID when a same-course citation callback is retained', () => {
    const onVideoSelect = vi.fn();
    const { result, rerender } = renderHook(({ selectedVideo }) => useVideoPlayback({ selectedVideo, onVideoSelect }), {
      initialProps: { selectedVideo: video(1) },
    });
    const retainedPlay = result.current.handleVideoPlayFromTime;
    rerender({ selectedVideo: video(2) });
    const element = player(); result.current.videoRef.current = element;
    act(() => retainedPlay(1, '00:02:00'));
    expect(element.currentTime).toBe(0); expect(element.play).not.toHaveBeenCalled();
    expect(onVideoSelect).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('requires a matching native binding when metadata arrives ahead of the media element', () => {
    const { result, rerender } = renderHook(({ selectedVideo }) => useVideoPlayback({ selectedVideo, onVideoSelect: vi.fn(), requireBoundVideo: true }), { initialProps: { selectedVideo: video(1) } });
    const previous = player(), target = player();
    const detach = result.current.bindVideo(1, previous);
    act(() => result.current.handleVideoPlayFromTime(2, '00:02:00'));
    rerender({ selectedVideo: video(2) });
    act(() => result.current.handleVideoCanPlay()); expect(previous.currentTime).toBe(0);
    const detachTarget = result.current.bindVideo(2, target);
    detach(); expect(result.current.videoRef.current).toBe(target);
    act(() => result.current.handleVideoCanPlay()); expect(target.currentTime).toBe(120);
    detachTarget(); expect(result.current.videoRef.current).toBeNull(); expect(target.pause).toHaveBeenCalled();
  });

  it('does not autoplay a pending seek while its private container is hidden', () => {
    const { result, rerender } = renderHook(({ selectedVideo }) => useVideoPlayback({ selectedVideo, onVideoSelect: vi.fn(), requireBoundVideo: true }), { initialProps: { selectedVideo: video(1) } });
    act(() => result.current.handleVideoPlayFromTime(2, '00:02:00'));
    rerender({ selectedVideo: video(2) });
    const element = player(), container = document.createElement('div'); container.hidden = true; container.append(element);
    const detach = result.current.bindVideo(2, element);
    act(() => result.current.handleVideoCanPlay()); expect(element.currentTime).toBe(0); expect(element.play).not.toHaveBeenCalled();
    detach();
  });

  it('cancels a removed video seek without cancelling a newer target', () => {
    const { result, rerender } = renderHook(({ selectedVideo }) => useVideoPlayback({ selectedVideo, onVideoSelect: vi.fn() }), { initialProps: { selectedVideo: video(1) } });
    act(() => { result.current.handleVideoPlayFromTime(2, '00:02:00'); result.current.cancelPendingVideo(2); });
    rerender({ selectedVideo: video(2) }); const element = player(); result.current.videoRef.current = element;
    act(() => result.current.handleVideoCanPlay()); expect(element.currentTime).toBe(0);
    act(() => { result.current.handleVideoPlayFromTime(3, '00:03:00'); result.current.cancelPendingVideo(2); });
    rerender({ selectedVideo: video(3) }); act(() => result.current.handleVideoCanPlay()); expect(element.currentTime).toBe(180);
  });

  it.each(['video', 'owner'] as const)('does not carry paused position into a different %s', changed => {
    const initialScope = {};
    const { result, rerender } = renderHook(({ scope, selectedVideo }) => useVideoPlayback({ scope, selectedVideo, onVideoSelect: vi.fn(), requireBoundVideo: true }), { initialProps: { scope: initialScope, selectedVideo: video(1) } });
    const previous = player(); previous.currentTime = 45;
    result.current.bindVideo(1, previous)();
    const id = changed === 'video' ? 2 : 1;
    rerender({ scope: changed === 'owner' ? {} : initialScope, selectedVideo: video(id) });
    const target = player(); result.current.bindVideo(id, target);
    act(() => result.current.handleVideoCanPlay());
    expect(target.currentTime).toBe(0); expect(target.play).not.toHaveBeenCalled();
  });

  it('clamps a restored paused position to refreshed media duration and consumes it once', () => {
    const { result } = renderHook(() => useVideoPlayback({ selectedVideo: video(1), onVideoSelect: vi.fn(), requireBoundVideo: true }));
    const previous = player(); previous.currentTime = 45; result.current.bindVideo(1, previous)();
    const target = player(); Object.defineProperty(target, 'duration', { value: 30 }); result.current.bindVideo(1, target);
    act(() => result.current.handleVideoCanPlay());
    expect(target.currentTime).toBe(30); expect(target.play).not.toHaveBeenCalled();
    target.currentTime = 20; act(() => result.current.handleVideoCanPlay()); expect(target.currentTime).toBe(20);
  });

});
