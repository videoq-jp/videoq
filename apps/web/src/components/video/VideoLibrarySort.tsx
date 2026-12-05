import { useLayoutEffect, useRef } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { LibraryOrdering } from '@/lib/video-library-parameters';
export type LibrarySortLabels = { uploadedDesc: string; uploadedAsc: string; titleAsc: string };

export function VideoLibrarySort({ value, onChange, labels, defaultOpen, restoreFocus = false }: {
  value: LibraryOrdering; onChange: (value: LibraryOrdering) => void; labels: LibrarySortLabels;
  defaultOpen?: boolean; restoreFocus?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { if (restoreFocus && !defaultOpen) trigger.current?.focus(); }, [restoreFocus, defaultOpen]);
  return <Select value={value} onValueChange={onChange} defaultOpen={defaultOpen} name="ordering">
    <SelectTrigger ref={trigger} id="videos-sort" blockSize="md" className="min-w-[min(100%,12rem)]"><SelectValue /></SelectTrigger>
    <SelectContent>
      <SelectItem value="uploaded_at_desc">{labels.uploadedDesc}</SelectItem>
      <SelectItem value="uploaded_at_asc">{labels.uploadedAsc}</SelectItem>
      <SelectItem value="title_asc">{labels.titleAsc}</SelectItem>
    </SelectContent>
  </Select>;
}
