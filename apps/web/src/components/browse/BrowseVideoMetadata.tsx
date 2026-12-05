import type { ReactNode } from 'react';
import { TagBadgeView } from '../video/TagBadgeView';
type Tag = { id: number; name: string; color: string };

/** Full tags remain available at the card's video-detail destination. */
export function BrowseVideoTags({ tags, moreLabel }: { tags: readonly Tag[]; moreLabel?: string }) {
  if (!tags.length) return null;
  return <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
    {tags.slice(0, 2).map(tag => <TagBadgeView key={tag.id} tag={tag} className="block max-w-full truncate text-std-16N-170" />)}
    {tags.length > 2 && moreLabel && <span className="text-std-16N-170">{moreLabel}</span>}
  </div>;
}

export function BrowseVideoMetadata({ date, tags = [], moreLabel, tagContent }: {
  date: ReactNode; tags?: readonly Tag[]; moreLabel?: string; tagContent?: ReactNode;
}) {
  return <><div>{date}</div>{tagContent ?? <BrowseVideoTags tags={tags} moreLabel={moreLabel} />}</>;
}
