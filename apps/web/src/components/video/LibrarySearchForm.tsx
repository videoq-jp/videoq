import type { ReactNode } from 'react';
import { BrowseSearchControl } from '../browse/BrowseSearch';
import { ButtonView } from '../ui/button-view';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { VideoLibrarySearchIcon } from './VideoLibrarySearchIcon';

/** Same visible label, native GET fallback and fields in either responsive position. */
export function LibrarySearchForm({ label, submitLabel, value, hiddenFields = [], placement = 'main', icon, onSubmit }: {
  label: string; submitLabel: string; value: string; hiddenFields?: [string, string][];
  placement?: 'header' | 'main'; icon?: ReactNode; onSubmit?: (value: string) => void;
}) {
  const id = placement === 'header' ? 'videos-query-header' : 'videos-query';
  return <BrowseSearchControl placement={placement}><form role="search" aria-label={label} method="get" data-library-search className="min-w-0"
    onSubmit={onSubmit ? event => { event.preventDefault(); const query = new FormData(event.currentTarget).get('q'); onSubmit(typeof query === 'string' ? query : ''); } : undefined}>
    {hiddenFields.map(([name, field], index) => <input key={`${name}:${index}`} type="hidden" name={name} value={field} />)}
    <Label htmlFor={id} className="mb-2 block">{label}</Label>
    <div className="flex min-w-0 flex-wrap items-start gap-2">
      <Input id={id} className="min-w-[min(100%,10rem)] flex-1" blockSize="md" name="q" type="search" defaultValue={value} />
      <ButtonView type="submit" variant="outline" size="md" className="shrink-0">{icon ?? <VideoLibrarySearchIcon className="mr-2 h-5 w-5" />}{submitLabel}</ButtonView>
    </div>
  </form></BrowseSearchControl>;
}
