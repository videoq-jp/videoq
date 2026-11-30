import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { VideoInCourse } from '@videoq/trpc';
import { timeStringToSeconds } from '@/lib/video/timestamp';
import { restorePausedPosition, seekAndPlay } from '@/lib/video/playback';

interface UseVideoPlaybackOptions {
  /** Optional mounted selection lifetime, independent of reusable numeric video IDs. */
  scope?: object;
  requireBoundVideo?: boolean;
  selectedVideo: Pick<VideoInCourse, 'id' | 'source_type'> | null;
  onVideoSelect: (videoId: number) => void;
  onMobileSwitch?: () => void;
}

interface UseVideoPlaybackReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  bindVideo: (videoId: number, node: HTMLVideoElement) => () => void;
  cancelPendingVideo: (videoId: number) => void;
  handleVideoSelect: (videoId: number) => void;
  handleVideoCanPlay: (event?: React.SyntheticEvent<HTMLVideoElement>) => void;
  handleVideoPlayFromTime: (videoId: number, startTime: string) => void;
  youtubeStartSeconds: number | null;
  youtubeSeekId: number;
}

type PlaybackTarget = { videoId: number; seconds: number; scope?: object };

export function useVideoPlayback({
  selectedVideo,
  onVideoSelect,
  onMobileSwitch,
  scope,
  requireBoundVideo = false,
}: UseVideoPlaybackOptions): UseVideoPlaybackReturn {
  const videoRef = useRef<HTMLVideoElement>(null);
  const owner = useRef({ scope, active: true });
  const selectedId = useRef(selectedVideo?.id);
  const bound = useRef<{ id: number; node: HTMLVideoElement; scope?: object } | null>(null);
  const pausedPosition = useRef<PlaybackTarget | null>(null);
  const pendingStartTimeRef = useRef<PlaybackTarget | null>(null);
  const [youtubeStart, setYoutubeStart] = useState<(PlaybackTarget & { seekId: number }) | null>(null);

  useLayoutEffect(() => {
    owner.current = { scope, active: true };
    pendingStartTimeRef.current = null;
    return () => { owner.current.active = false; };
  }, [scope]);
  useLayoutEffect(() => { selectedId.current = selectedVideo?.id; }, [selectedVideo?.id]);
  const currentOwner = () => owner.current.active && owner.current.scope === scope;

  const bindVideo = useCallback((id: number, node: HTMLVideoElement) => {
    if (pausedPosition.current && (pausedPosition.current.videoId !== id || pausedPosition.current.scope !== scope)) pausedPosition.current = null;
    const binding = { id, node, scope };
    bound.current = binding; videoRef.current = node;
    return () => {
      node.pause();
      if (bound.current === binding) {
        // An admission check may temporarily detach this same selected media.
        // Restore position after metadata, without resuming playback. Switching
        // to another ID or owner discards this one-position checkpoint.
        pausedPosition.current = Number.isFinite(node.currentTime) && node.currentTime > 0 ? { videoId: id, seconds: node.currentTime, scope } : null;
        bound.current = null;
        if (videoRef.current === node) videoRef.current = null;
      }
    };
  }, [scope]);
  const canUse = (node: HTMLVideoElement, id: number) => !node.closest('[hidden]') && (!requireBoundVideo || (bound.current?.node === node && bound.current.id === id && bound.current.scope === scope));
  const cancelPendingVideo = useCallback((id: number) => {
    if (!owner.current.active || owner.current.scope !== scope) return;
    if (pendingStartTimeRef.current?.videoId === id) pendingStartTimeRef.current = null;
    setYoutubeStart(previous => previous?.videoId === id ? null : previous);
  }, [scope]);

  const handleVideoSelect = (videoId: number) => {
    if (!currentOwner()) return;
    pendingStartTimeRef.current = null;
    setYoutubeStart(null);
    onVideoSelect(videoId);
  };

  const handleVideoCanPlay = (event?: React.SyntheticEvent<HTMLVideoElement>) => {
    if (!currentOwner()) return;
    const target = pendingStartTimeRef.current;
    const videoElement = event?.currentTarget ?? videoRef.current;
    if (target && target.scope === scope && target.videoId === selectedId.current && videoElement && videoElement === videoRef.current && canUse(videoElement, target.videoId)) {
      pendingStartTimeRef.current = null;
      pausedPosition.current = null;
      seekAndPlay(videoElement, target.seconds);
    } else if (!target && videoElement && videoElement === videoRef.current && pausedPosition.current && pausedPosition.current.videoId === selectedId.current && pausedPosition.current.scope === scope && canUse(videoElement, pausedPosition.current.videoId)) {
      const saved = pausedPosition.current;
      if (restorePausedPosition(videoElement, saved.seconds)) pausedPosition.current = null;
    }
  };

  const handleVideoPlayFromTime = (videoId: number, startTime: string) => {
    if (!currentOwner()) return;
    const seconds = timeStringToSeconds(startTime);

    onMobileSwitch?.();

    if (selectedId.current === videoId && videoRef.current && canUse(videoRef.current, videoId)) {
      pendingStartTimeRef.current = null;
      pausedPosition.current = null;
      setYoutubeStart(null);
      seekAndPlay(videoRef.current, seconds);
    } else {
      const target = { videoId, seconds, scope };
      pendingStartTimeRef.current = target;
      // Each click must reload the embed, even when its start time is unchanged.
      setYoutubeStart(previous => ({ ...target, seekId: (previous?.seekId ?? 0) + 1 }));
      if (selectedId.current !== videoId) onVideoSelect(videoId);
    }
  };

  const youtubeTarget = selectedVideo?.source_type === 'youtube' && youtubeStart?.scope === scope && youtubeStart?.videoId === selectedVideo.id
    ? youtubeStart : null;

  return {
    videoRef,
    bindVideo,
    cancelPendingVideo,
    handleVideoSelect,
    handleVideoCanPlay,
    handleVideoPlayFromTime,
    youtubeStartSeconds: youtubeTarget?.seconds ?? null,
    youtubeSeekId: youtubeTarget?.seekId ?? 0,
  };
}
