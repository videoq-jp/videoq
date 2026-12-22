import type { ReactNode } from 'react';
import { ChipLabel } from '@/components/ui/chip-label';
import { resolveTagChipColor } from '@/lib/tagColors';
import { cn } from '@/lib/digital-agency/cn';

export function TagBadgeView({ tag, size = 'md', className, children }: {
  tag: { name: string; color: string }; size?: 'sm' | 'md'; className?: string; children?: ReactNode;
}) {
  return <ChipLabel variant="outlined" color={resolveTagChipColor(tag.color)} className={cn('min-h-0', size === 'sm' ? 'px-2 py-0.5 text-oln-14N-100' : 'px-2.5 py-1 text-std-17N-170', className)}>
    {tag.name}{children}
  </ChipLabel>;
}
