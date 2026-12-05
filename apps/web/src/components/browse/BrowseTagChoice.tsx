'use client';
import { useId } from 'react';
import { Checkbox } from '../ui/checkbox';
import { resolveTagChipColor } from '@/lib/tagColors';

/** The data attribute also supports the server toolbar's delegated URL updates. */
export function BrowseTagChoice({ tag, selected, onToggle }: {
  tag: { id: number; name: string; color: string; video_count?: number };
  selected: boolean;
  onToggle?: (id: number) => void;
}) {
  const id = useId();
  const color = resolveTagChipColor(tag.color);
  return <div className="flex min-h-11 min-w-0 max-w-full items-start gap-2">
    <Checkbox id={id} size="lg" checked={selected} data-library-tag={tag.id}
      onCheckedChange={onToggle ? () => onToggle(tag.id) : undefined} />
    <label htmlFor={id} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 text-std-16N-170 text-solid-gray-800 [overflow-wrap:anywhere]">
      <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-solid-gray-600" style={{ backgroundColor: `var(--color-${color === 'gray' ? 'solid-gray-600' : `${color}-700`})` }} />
      <span className="min-w-0">{tag.video_count === undefined ? tag.name : `${tag.name} (${tag.video_count})`}</span>
    </label>
  </div>;
}
