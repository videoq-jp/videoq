import type { ComponentProps, ReactNode } from 'react';
import { ChipLabel } from '@/components/ui/chip-label';
import { getStatusChipColor } from '@/lib/utils/video';
import { cn } from '@/lib/digital-agency/cn';

function StatusIcon({ status }: { status: string }) {
  if (status === 'completed') {
    return (
      <svg className="mr-1 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
      </svg>
    );
  }
  if (status === 'processing' || status === 'indexing' || status === 'uploading') {
    return (
      <svg className="mr-1 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M6 2v6l2.5 2.5L6 13v6l6-2 6 2v-6l-2.5-2.5L18 8V2l-6 2-6-2z" />
      </svg>
    );
  }
  return (
    <svg className="mr-1 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
    </svg>
  );
}

export function StatusBadgeWithIcon({ status, label, className }: { status: string; label: string; className?: string }) {
  return (
    <ChipLabel
      variant="filled-1"
      color={getStatusChipColor(status)}
      className={cn('inline-flex min-h-0 items-center text-oln-14N-100', className)}
    >
      <StatusIcon status={status} />
      {label}
    </ChipLabel>
  );
}

export function VideoPlaceholder({ className }: { className?: string } = {}) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-solid-gray-200">
      <svg className={cn('h-8 w-8 text-solid-gray-500', className)} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
        />
      </svg>
    </div>
  );
}

/** Identical row presentation for the client application and Server Components. */
export function VideoCardView({ title, thumbnail, date, tags, tagContent, status, statusLabel, statusContent, className, ...props }: Omit<ComponentProps<'div'>, 'title'> & {
  title: string; thumbnail: ReactNode; date: ReactNode; tags?: ReactNode; tagContent?: ReactNode; status: string; statusLabel: string; statusContent?: ReactNode;
}) {
  return <div {...props} data-video-card className={cn('group grid w-full cursor-pointer grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-4 gap-y-2 px-2 py-6 sm:flex sm:items-center md:px-4', className)}>
    <div className="row-span-2 aspect-video w-28 shrink-0 overflow-hidden border border-solid-gray-420 bg-solid-gray-100 sm:w-36">{thumbnail}</div>
    <div className="min-w-0 flex-1">
      <p className="break-words text-std-17B-170 text-solid-gray-800 group-hover:underline">{title}</p>
      <p className="mt-1 text-dns-14N-130 text-solid-gray-600">{date}</p>
      {tagContent ?? (tags && <VideoCardTags>{tags}</VideoCardTags>)}
    </div>
    {statusContent ?? <VideoCardStatus status={status} label={statusLabel} />}
  </div>;
}

export function MissingVideoPlaceholder({ className }: { className?: string } = {}) {
  return (
        <div className="absolute inset-0 flex items-center justify-center">
          <svg
            className={cn('h-8 w-8 text-solid-gray-420', className)}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
            />
          </svg>
        </div>
  );
}

export function VideoCardStatus({ status, label }: { status: string; label: string }) {
  return <div className="col-start-2 shrink-0"><StatusBadgeWithIcon status={status} label={label} /></div>;
}

export function VideoCardTags({ children }: { children: ReactNode }) {
  return <div className="mt-2 flex flex-wrap gap-1">{children}</div>;
}
