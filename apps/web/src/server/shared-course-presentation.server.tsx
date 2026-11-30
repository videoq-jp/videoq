import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { VideoInCourse } from '@videoq/trpc';
import { SharedVideoItemView } from '../components/video/SharedVideoItemView';
import { StatusBadgeView } from '../components/common/StatusBadgeView';
import { getStatusLabel } from '../lib/utils/video';

/** Server supplies both original visual states; Client needs only IDs and events. */
export function sharedCourseVideoRows(videos: readonly VideoInCourse[], t: TFunction) {
  const badges = new Map<string, ReactNode>();
  return videos.map(video => {
    if (!badges.has(video.status)) badges.set(video.status, <StatusBadgeView status={video.status} label={t(getStatusLabel(video.status))} size="xs" className="mt-1 ml-0" />);
    const status = badges.get(video.status);
    return { id: video.id, active: <SharedVideoItemView title={video.title} isSelected status={status} />,
      inactive: <SharedVideoItemView title={video.title} isSelected={false} status={status} /> };
  });
}
