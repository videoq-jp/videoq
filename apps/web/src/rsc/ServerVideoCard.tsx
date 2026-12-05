import type { VideoListItem } from '@videoq/trpc';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { features } from '../lib/deployment';
import { API_URL } from '../lib/apiConfig';
import { localizedPath } from '../lib/seo';
import { getStatusLabel, getVideoDisplayStatus } from '../lib/utils/video';
import { StatusBadgeWithIcon } from '../components/video/VideoCardView';
import { VideoPlaceholder, MissingVideoPlaceholder } from '../components/video/VideoCardView';
import { BrowseCard } from '../components/browse/BrowseCard';
import { BrowseVideoMetadata } from '../components/browse/BrowseVideoMetadata';
import { ApplicationLink } from './ApplicationLink';
import { LocalizedTime } from './LocalizedTime';
import { LibraryThumbnail } from './LibraryThumbnail';
import { requestScope } from '../server/request-scope.server';

export function ServerVideoCard({ video, locale, t, presentation }: { video: VideoListItem; locale: 'ja' | 'en'; t: TFunction;
  presentation?: { statusContent: ReactNode; tagContent?: ReactNode; previewPlaceholder: ReactNode; missingPlaceholder: ReactNode };
}) {
  const scope = requestScope();
  const api = new URL(API_URL, scope.runtime.publicOrigin ?? scope.request.url);
  const mediaUrl = (file: string) => /^https?:\/\//.test(file) ? file : file.startsWith('/') ? `${api.origin}${file}` : `${api.origin}${api.pathname.replace(/\/$/, '')}/${file}`;
  const thumbnail = features.youtube && video.source_type === 'youtube' && video.youtube_video_id
    ? <div className="relative h-full w-full overflow-hidden bg-solid-gray-100"><img src={`https://img.youtube.com/vi/${encodeURIComponent(video.youtube_video_id)}/hqdefault.jpg`} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /></div>
    : video.file ? <LibraryThumbnail src={mediaUrl(video.file)}>{presentation?.previewPlaceholder ?? <VideoPlaceholder className="text-solid-gray-700" />}</LibraryThumbnail>
      : <div className="relative h-full w-full overflow-hidden bg-solid-gray-100">{presentation?.missingPlaceholder ?? <MissingVideoPlaceholder className="text-solid-gray-700" />}</div>;
  const status = getVideoDisplayStatus(video);
  return <BrowseCard kind="video" title={video.title} primaryLink={<ApplicationLink to={localizedPath(`/videos/${video.id}`, locale)} />} image={thumbnail}
    metadata={<BrowseVideoMetadata date={<LocalizedTime iso={video.uploaded_at} locale={locale} format="video" />} tags={video.tags} tagContent={presentation?.tagContent} moreLabel={t('videos.list.moreTags', { count: (video.tags?.length ?? 0) - 2 })} />}
    status={presentation?.statusContent ?? <StatusBadgeWithIcon status={status} label={t(getStatusLabel(status))} className="text-std-16N-170" />}
  />;
}
