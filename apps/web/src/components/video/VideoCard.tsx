import { features } from "@/lib/deployment";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { VideoInCourse, VideoList as VideoListType } from '@/lib/api';
import { apiClient } from '@/lib/api';
import { formatDate, getStatusLabel, getVideoDisplayStatus } from '@/lib/utils/video';
import { Link } from '@/lib/i18n';
import { TagBadge } from './TagBadge';
import { BrowseCard } from '../browse/BrowseCard';
import { BrowseVideoMetadata } from '../browse/BrowseVideoMetadata';
import { StatusBadgeWithIcon } from './VideoCardView';
import { VideoCardView, VideoPlaceholder, MissingVideoPlaceholder } from './VideoCardView';

interface VideoCardProps {
  video: VideoListType | VideoInCourse;
  showLink?: boolean;
  className?: string;
  onClick?: () => void;
  variant?: 'row' | 'browse';
}

/**
 * Custom hook that uses IntersectionObserver to detect when an element
 * enters the viewport. Once visible, stays true (no unloading on scroll-out).
 */
function useInView(rootMargin = '200px') {
  const ref = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || isInView) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsInView(true);
        }
      },
      { rootMargin },
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [isInView, rootMargin]);

  return { ref, isInView };
}

function getYoutubeThumbnailUrl(videoId?: string | null): string | null {
  if (!videoId) return null;
  return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
}

function VideoThumbnail({
  video,
  videoRef,
  decorative = false,
}: {
  video: VideoListType | VideoInCourse;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  decorative?: boolean;
}) {
  const { ref: thumbRef, isInView } = useInView('200px');

  const youtubeThumb =
    features.youtube && video.source_type === 'youtube' ? getYoutubeThumbnailUrl(video.youtube_video_id) : null;

  return (
    <div ref={thumbRef} className="relative h-full w-full overflow-hidden bg-solid-gray-100">
      {youtubeThumb ? (
        <img
          className="absolute inset-0 h-full w-full object-cover"
          src={youtubeThumb}
          alt={decorative ? '' : video.title}
          loading="lazy"
        />
      ) : video.file ? (
        isInView ? (
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-cover"
            muted
            playsInline
            preload="metadata"
            aria-hidden={decorative || undefined}
            tabIndex={decorative ? -1 : undefined}
            src={apiClient.getVideoUrl(video.file)}
          />
        ) : (
          <VideoPlaceholder className={decorative ? 'text-solid-gray-700' : undefined} />
        )
      ) : (
        <MissingVideoPlaceholder className={decorative ? 'text-solid-gray-700' : undefined} />
      )}
    </div>
  );
}

export function VideoCard({ video, showLink = true, className = '', onClick, variant = 'row' }: VideoCardProps) {
  const { t, i18n } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleMouseEnter = useCallback(() => {
    void videoRef.current?.play().catch(() => {});
  }, []);

  const handleMouseLeave = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.pause();
    vid.currentTime = 0;
  }, []);

  if (variant === 'browse' && showLink) {
    const tags = 'tags' in video ? video.tags ?? [] : [];
    const status = getVideoDisplayStatus(video);
    return <BrowseCard kind="video" title={video.title}
      primaryLink={<Link href={`/videos/${video.id}`} onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave} />}
      image={<VideoThumbnail video={video} videoRef={videoRef} decorative />}
      status={<StatusBadgeWithIcon status={status} label={t(getStatusLabel(status))} className="text-std-16N-170" />}
      metadata={<BrowseVideoMetadata date={formatDate(video.uploaded_at, 'full', i18n.language)} tags={tags} moreLabel={t('videos.list.moreTags', { count: tags.length - 2 })} />}
    />;
  }

  const rowContent = (
    <VideoCardView
      className={className}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      title={video.title}
      thumbnail={<VideoThumbnail video={video} videoRef={videoRef} />}
      date={formatDate(video.uploaded_at, 'full', i18n.language)}
      tags={'tags' in video && video.tags?.length ? video.tags.map(tag => <TagBadge key={tag.id} tag={tag} size="sm" />) : undefined}
      status={getVideoDisplayStatus(video)}
      statusLabel={t(getStatusLabel(getVideoDisplayStatus(video)))}
    />
  );

  if (showLink && 'id' in video) {
    return (
      <Link href={`/videos/${video.id}`} className="block no-underline">
        {rowContent}
      </Link>
    );
  }

  if (onClick) {
    return (
      <div
        onClick={onClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
      >
        {rowContent}
      </div>
    );
  }

  return rowContent;
}
