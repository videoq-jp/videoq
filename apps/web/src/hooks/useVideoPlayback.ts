import { useLayoutEffect, useRef, useState } from 'react';
import type { VideoInCourse } from '@videoq/trpc';
import { timeStringToSeconds } from '@/lib/utils/video';
import { seekAndPlay } from '@/lib/video/playback';

interface UseVideoPlaybackOptions {
  /** Optional mounted selection lifetime, independent of reusable numeric video IDs. */
  scope?: object;
  selectedVideo: Pick<VideoInCourse, 'id' | 'source_type'> | null;
  onVideoSelect: (videoId: number) => void;
  onMobileSwitch?: () => void;
}

interface UseVideoPlaybackReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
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
}: UseVideoPlaybackOptions): UseVideoPlaybackReturn {
  const videoRef = useRef<HTMLVideoElement>(null);
  const owner = useRef({ scope, active: true });
  const selectedId = useRef(selectedVideo?.id);
  const pendingStartTimeRef = useRef<PlaybackTarget | null>(null);
  const [youtubeStart, setYoutubeStart] = useState<(PlaybackTarget & { seekId: number }) | null>(null);

  useLayoutEffect(() => {
    owner.current = { scope, active: true };
    pendingStartTimeRef.current = null;
    return () => { owner.current.active = false; };
  }, [scope]);
  useLayoutEffect(() => { selectedId.current = selectedVideo?.id; }, [selectedVideo?.id]);
  const currentOwner = () => owner.current.active && owner.current.scope === scope;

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
    if (target && target.scope === scope && target.videoId === selectedId.current && videoElement && videoElement === videoRef.current) {
      pendingStartTimeRef.current = null;
      seekAndPlay(videoElement, target.seconds);
    }
  };

  const handleVideoPlayFromTime = (videoId: number, startTime: string) => {
    if (!currentOwner()) return;
    const seconds = timeStringToSeconds(startTime);

    onMobileSwitch?.();

    if (selectedId.current === videoId && videoRef.current) {
      pendingStartTimeRef.current = null;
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
    handleVideoSelect,
    handleVideoCanPlay,
    handleVideoPlayFromTime,
    youtubeStartSeconds: youtubeTarget?.seconds ?? null,
    youtubeSeekId: youtubeTarget?.seekId ?? 0,
  };
}
