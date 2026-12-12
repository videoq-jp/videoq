import { ChipLabel } from '@/components/ui/chip-label';
import { getStatusChipColor, type DisplayVideoStatus } from '@/lib/utils/video';
import { cn } from '@/lib/digital-agency/cn';

export interface StatusBadgeViewProps { status: DisplayVideoStatus; label: string; size?: 'xs' | 'sm' | 'md'; className?: string; }

/** Keep the existing badge presentation independent of the translation provider. */
export function StatusBadgeView({ status, label, size = 'sm', className }: StatusBadgeViewProps) {
  const sizeClass =
    size === 'xs'
      ? 'min-h-0 text-oln-14N-100 py-0.5 px-1.5'
      : size === 'sm'
        ? 'min-h-0 text-oln-14N-100'
        : undefined;

  return (
    <ChipLabel
      variant="filled-1"
      color={getStatusChipColor(status)}
      className={cn(sizeClass, className)}
    >
      {label}
    </ChipLabel>
  );
}
