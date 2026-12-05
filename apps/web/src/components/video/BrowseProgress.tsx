import { Hourglass } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/digital-agency/cn';

/** DADS: partial-page work uses a stationary hourglass, with text for its state. */
export function BrowseProgressIcon({ className }: { className?: string }) {
  return <Hourglass aria-hidden="true" data-indicator="static" className={cn('size-6 shrink-0', className)} />;
}

export function BrowseProgress({ label, value, children, inline = false }: { label: string; value?: number; children?: ReactNode; inline?: boolean }) {
  const progress = value !== undefined && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : undefined;
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}
    className={cn('flex items-center text-std-17N-170 text-solid-gray-800', inline ? 'justify-start gap-2' : 'flex-col justify-center gap-4 py-4 text-center')}>
    <BrowseProgressIcon />
    <span>{children ?? label}</span>
  </div>;
}

/** Preserve polite live updates when a partial-page operation starts or finishes. */
export function BrowseLoadingStatus({ label }: { label: string }) {
  return <div role="status"><BrowseProgress inline label={label} /></div>;
}
