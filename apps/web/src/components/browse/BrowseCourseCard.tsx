import type { CourseListItem } from '@videoq/trpc';
import { CoursePreview } from './CoursePreview';
import type { ComponentProps, ReactNode } from 'react';
import { BrowseCard } from './BrowseCard';

/** Card content is shared by the SPA and server-prepared course catalog. */
export function BrowseCourseCard({ title, primaryLink, description, count, member, actions, image, preview, sharing }: {
  title: string; primaryLink: ComponentProps<typeof BrowseCard>['primaryLink']; description: string;
  count: ReactNode; preview?: CourseListItem['preview_video']; member?: ReactNode; sharing?: ReactNode; actions?: ReactNode; image?: ReactNode;
}) {
  const fallback = <div className="flex h-full items-center justify-center bg-solid-gray-100">
    <svg aria-hidden="true" viewBox="0 0 80 64" width="80" height="64" className="text-solid-gray-600"><path d="M14 8h52M10 16h60M6 24h68v34H6z" fill="none" stroke="currentColor" strokeWidth="3" /><path d="m34 33 15 8-15 8z" fill="currentColor" /></svg>
  </div>;
  return <BrowseCard headingLevel={member ? 'h3' : 'h2'} kind="course" title={title} primaryLink={primaryLink}
    image={<div className="relative h-full w-full">{image ?? <CoursePreview preview={preview} fallback={fallback} />}<div className="absolute bottom-3 right-3">{count}</div></div>}
    metadata={<><p className="line-clamp-2">{description}</p>{(member || sharing) && <div className="mt-2 flex flex-wrap gap-2">{member}{sharing}</div>}</>}
    actions={actions}
  />;
}
