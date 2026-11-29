import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { VideoListItem } from '@videoq/trpc';
import { MenuListItem } from '../components/ui/menu-list';
import { StatusBadgeWithIcon, VideoPlaceholder, MissingVideoPlaceholder } from '../components/video/VideoCardView';
import { TagBadgeView } from '../components/video/TagBadgeView';
import { getStatusLabel, getVideoDisplayStatus } from '../lib/utils/video';
import { ServerVideoCard } from './ServerVideoCard';

export function ServerVideoRows({ videos, locale, t }: { videos: VideoListItem[]; locale: 'ja' | 'en'; t: TFunction }) {
  // Reuse element identities within this render only. Flight can reference the
  // same presentation instead of serializing each badge/placeholder per row.
  const statuses = new Map<string, ReactNode>(), tags = new Map<string, ReactNode>();
  const previewPlaceholder = <VideoPlaceholder />, missingPlaceholder = <MissingVideoPlaceholder />;
  return <>{videos.map(video => {
    const status = getVideoDisplayStatus(video);
    if (!statuses.has(status)) statuses.set(status, <StatusBadgeWithIcon status={status} label={t(getStatusLabel(status))} />);
    const tagNodes = video.tags?.length ? video.tags.map(tag => {
      const key = JSON.stringify([tag.id, tag.name, tag.color]);
      if (!tags.has(key)) tags.set(key, <TagBadgeView key={tag.id} tag={tag} size="sm" />);
      return tags.get(key);
    }) : undefined;
    return <MenuListItem key={video.id} className="border-b border-solid-gray-200"><ServerVideoCard video={video} locale={locale} t={t} presentation={{ statusBadge: statuses.get(status), tags: tagNodes, previewPlaceholder, missingPlaceholder }} /></MenuListItem>;
  })}</>;
}
