import type { ReactNode } from 'react';
import { ChipLabel } from '@/components/ui/chip-label';

/** Shared course row presentation; callers supply navigation and sorting controls. */
export function VideoCourseRowView({ name, description, videoCountLabel, memberLabel, videoCountContent, memberContent, open, dragHandle, actions }: {
  name: string; description: string; videoCountLabel: string; memberLabel?: string; videoCountContent?: ReactNode; memberContent?: ReactNode;
  open: (content: ReactNode, className: string) => ReactNode;
  dragHandle?: ReactNode; actions: ReactNode;
}) {
  return <div className="flex w-full items-start gap-2 px-2 py-3 md:items-center md:gap-3 md:px-4">
    {dragHandle}
    <div className="flex min-w-0 flex-1 flex-col gap-2 md:flex-row md:items-center md:gap-3">
      {open(<>
        <span className="block truncate text-std-17B-170 text-solid-gray-800 hover:underline">{name}</span>
        <span className="mt-1 block truncate text-std-17N-170 text-solid-gray-600">{description}</span>
      </>, 'min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-black focus-visible:bg-yellow-300')}
      <div className="flex flex-wrap items-center gap-2">
        {videoCountContent ?? <VideoCourseCount label={videoCountLabel} />}
        {memberContent ?? (memberLabel ? <VideoCourseMemberBadge label={memberLabel} /> : null)}
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">{actions}</div>
      </div>
    </div>
  </div>;
}

export function VideoCourseCount({ label }: { label: string }) {
  return <ChipLabel variant="filled-1" color="blue" className="min-h-0 shrink-0 text-oln-14N-100">{label}</ChipLabel>;
}
export function VideoCourseMemberBadge({ label }: { label: string }) {
  return <ChipLabel variant="filled-1" color="gray" className="min-h-0 shrink-0 text-oln-14N-100">{label}</ChipLabel>;
}
