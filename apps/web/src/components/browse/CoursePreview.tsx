'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CourseListItem } from '@videoq/trpc';
import { features } from '@/lib/deployment';
import { API_URL } from '@/lib/apiConfig';
import { coursePreviewMediaUrl } from '@/lib/course-preview-media';

/** Native lazy images or a visible-only, muted first frame. No per-card metadata request. */
export function CoursePreview({ preview, fallback }: { preview: CourseListItem['preview_video']; fallback: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const youtube = features.youtube && preview?.source_type === 'youtube' && preview.youtube_video_id
    ? `https://img.youtube.com/vi/${encodeURIComponent(preview.youtube_video_id)}/hqdefault.jpg` : null;
  const media = !youtube && preview?.file ? coursePreviewMediaUrl(preview.file, API_URL) : null;
  const source = youtube ?? media;
  useEffect(() => {
    if (!media || !root.current || visible) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setVisible(true); }, { rootMargin: '200px' });
    observer.observe(root.current); return () => observer.disconnect();
  }, [media, visible]);
  return <div ref={root} className="relative h-full w-full overflow-hidden bg-solid-gray-100">
    {!source || failedSource === source ? fallback : youtube
      ? <img src={youtube} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={() => setFailedSource(source)} />
      : visible ? <video src={media!} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1}
        className="absolute inset-0 h-full w-full object-cover" onError={() => setFailedSource(source)}
        onLoadedMetadata={event => { const video = event.currentTarget; if (video.duration > 0) { try { video.currentTime = Math.min(0.1, video.duration / 2); } catch { setFailedSource(source); } } }} /> : fallback}
  </div>;
}
