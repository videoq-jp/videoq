import { Hourglass } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/digital-agency/cn';

/** DADS: partial-page work uses a stationary hourglass, with text for its state. */
export function BrowseProgressIcon({ className }: { className?: string }) {
  return <Hourglass aria-hidden="true" data-indicator="static" className={cn('size-6 shrink-0', className)} />;
}

export function BrowseProgress({ label, value, children }: { label: string; value?: number; children?: ReactNode }) {
  const progress = value !== undefined && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : undefined;
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}
    className="flex flex-col items-center justify-center gap-4 py-4 text-center text-std-17N-170 text-solid-gray-800">
    <BrowseProgressIcon />
    <span>{children ?? label}</span>
  </div>;
}
