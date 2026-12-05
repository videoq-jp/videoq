import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { VideoListItem } from '@videoq/trpc';
import { StatusBadgeWithIcon, VideoPlaceholder, MissingVideoPlaceholder } from '../components/video/VideoCardView';
import { getStatusLabel, getVideoDisplayStatus } from '../lib/utils/video';
import { BrowseVideoTags } from '../components/browse/BrowseVideoMetadata';
import { ServerVideoCard } from './ServerVideoCard';

export function ServerVideoRows({ videos, locale, t }: { videos: VideoListItem[]; locale: 'ja' | 'en'; t: TFunction }) {
  // Reuse element identities within this render only. Flight can reference the
  // same presentation instead of serializing each badge/placeholder per row.
  const statuses = new Map<string, ReactNode>(), tagGroups = new Map<string, ReactNode>();
  const previewPlaceholder = <VideoPlaceholder className="text-solid-gray-700" />, missingPlaceholder = <MissingVideoPlaceholder className="text-solid-gray-700" />;
  return <>{videos.map(video => {
    const status = getVideoDisplayStatus(video);
    if (!statuses.has(status)) statuses.set(status, <StatusBadgeWithIcon status={status} label={t(getStatusLabel(status))} className="text-std-16N-170" />);
    const tags = video.tags ?? [];
    const groupKey = JSON.stringify([tags.slice(0, 2).map(tag => [tag.id, tag.name, tag.color]), tags.length]);
    if (!tagGroups.has(groupKey)) tagGroups.set(groupKey, <BrowseVideoTags tags={tags} moreLabel={t('videos.list.moreTags', { count: tags.length - 2 })} />);
    return <li key={video.id} className="min-w-0"><ServerVideoCard video={video} locale={locale} t={t} presentation={{ statusContent: statuses.get(status), tagContent: tagGroups.get(groupKey), previewPlaceholder, missingPlaceholder }} /></li>;
  })}</>;
}
