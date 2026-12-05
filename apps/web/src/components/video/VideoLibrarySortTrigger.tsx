import { selectTriggerVariants, SelectTriggerArrow } from '@/components/ui/select-trigger-view';
import { cn } from '@/lib/digital-agency/cn';

export function VideoLibrarySortTrigger({ label }: { label: string }) {
  return <button id="videos-sort" type="button" role="combobox" aria-expanded="false" aria-haspopup="listbox" data-slot="select-trigger" data-size="md" data-state="closed" className={cn(selectTriggerVariants({ blockSize: 'md' }), 'min-w-[min(100%,12rem)]')}>
    <span>{label}</span><span aria-hidden="true"><SelectTriggerArrow /></span>
  </button>;
}
