import type { ReactNode } from 'react';
import { VideoLibrarySearchIcon } from './VideoLibrarySearchIcon';
import { Button } from '@/components/ui/button';
import { ButtonView } from '@/components/ui/button-view';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ChipLabel } from '@/components/ui/chip-label';
import { resolveTagChipColor } from '@/lib/tagColors';
import { cn } from '@/lib/digital-agency/cn';
import { BrowseDisclosure } from '../browse/BrowseDisclosure';
import { BrowseTagFilter } from '../browse/BrowseTagFilter';

type StatusFilter = 'all' | 'completed' | 'processing' | 'error';
import type { LibraryToolbarLabels } from '@/lib/video-library-labels';
export { LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '@/lib/video-library-labels';

export function VideoLibraryToolbar({ labels, searchQuery, searchIcon, sortControl, statusFilter, selectedTagIds, tags, tagManagement, onSearchSubmit, onStatusChange, onTagToggle, onClear, hiddenFields = [] }: {
  labels: LibraryToolbarLabels; searchQuery: string; searchIcon?: ReactNode; sortControl: ReactNode; statusFilter: StatusFilter;
  selectedTagIds: number[]; tags: { id: number; name: string; color: string; video_count?: number }[]; tagManagement: ReactNode;
  onSearchSubmit?: (value: string) => void;
  hiddenFields?: [string, string][];
  onStatusChange?: (value: StatusFilter) => void; onTagToggle?: (id: number) => void; onClear?: () => void;
}) {
  const StatusButton = onStatusChange ? Button : ButtonView;
  return (
          <section className="mb-6 min-w-0">
            <div className="flex flex-col gap-6 lg:flex-row lg:flex-wrap lg:items-end">
              <form role="search" aria-label={labels.searchPlaceholder} method="get" data-library-search className="min-w-[min(100%,24rem)] flex-1"
                onSubmit={onSearchSubmit ? event => { event.preventDefault(); const value = new FormData(event.currentTarget).get('q'); onSearchSubmit(typeof value === 'string' ? value : ''); } : undefined}>
                {hiddenFields.map(([name, value], index) => <input key={`${name}:${index}`} type="hidden" name={name} value={value} />)}
                <Label htmlFor="videos-query" className="mb-2 block">{labels.searchPlaceholder}</Label>
                <div className="flex min-w-0 flex-wrap items-start gap-2">
                  <Input id="videos-query" className="min-w-[min(100%,10rem)] flex-1" blockSize="md" name="q" type="search" defaultValue={searchQuery} />
                  <StatusButton type="submit" variant="outline" size="md" className="shrink-0">
                    {searchIcon ?? <VideoLibrarySearchIcon className="mr-2 h-5 w-5" />}{labels.searchSubmit}
                  </StatusButton>
                </div>
              </form>
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                <Label htmlFor="videos-sort" size="sm" className="whitespace-nowrap">
                  {labels['sortLabel']}
                </Label>
                {sortControl}
              </div>
            </div>

            {(searchQuery !== '' || statusFilter !== 'all' || selectedTagIds.length > 0) && <p className="mt-4 text-std-16N-170">{labels.activeFilters}: {Number(searchQuery !== '') + Number(statusFilter !== 'all') + selectedTagIds.length}</p>}
            <div className="mt-4">
            <BrowseDisclosure title={labels.details}>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex min-w-0 flex-wrap items-center gap-4">
                {(
                  [
                    { key: 'all', label: labels['filter.all'] },
                    { key: 'completed', label: labels['filter.completed'] },
                    { key: 'processing', label: labels['filter.processing'] },
                    { key: 'error', label: labels['filter.error'] },
                  ] as { key: StatusFilter; label: string }[]
                ).map(({ key, label }) => (
                  <StatusButton
                    key={key}
                    type="button"
                    size="md"
                    aria-pressed={statusFilter === key}
                    variant={statusFilter === key ? 'solid' : 'outline'}
                    data-library-status={key}
                    onClick={onStatusChange ? () => onStatusChange(key) : undefined}
                  >
                    {label}
                  </StatusButton>
                ))}
              </div>

              {tags.length > 0 && (
                <>
                  <div className="mx-2 hidden h-6 w-px bg-solid-gray-300 sm:block" />
                  <BrowseTagFilter label={labels.tagSearch} emptyLabel={labels.noMatchingTags} items={tags.map((tag) => {
                      const isSelected = selectedTagIds.includes(tag.id);
                      return { id: tag.id, name: tag.name, content: (
                        <button
                          key={tag.id}
                          type="button"
                          data-library-tag={tag.id}
                          onClick={onTagToggle ? () => onTagToggle(tag.id) : undefined}
                          className={cn(
                            'inline-flex min-h-11 max-w-full items-center rounded-8 transition-opacity focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-black focus-visible:ring-2 focus-visible:ring-yellow-300',
                            isSelected ? 'ring-2 ring-key-900 ring-offset-2' : 'hover:bg-solid-gray-50',
                          )}
                          aria-pressed={isSelected}
                        >
                          <ChipLabel
                            variant={isSelected ? 'filled-1' : 'outlined'}
                            color={resolveTagChipColor(tag.color)}
                            className="block min-h-0 max-w-full text-oln-14N-100 [overflow-wrap:anywhere]"
                          >
                            {tag.name}
                            {tag.video_count !== undefined && (
                              <span className="ml-1">({tag.video_count})</span>
                            )}
                          </ChipLabel>
                        </button>
                      ) };
                    })} />
                </>
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-4"><StatusButton type="button" variant="outline" size="md" data-library-clear onClick={onClear}>{labels.clearFilters}</StatusButton>{tagManagement}</div>
            </BrowseDisclosure>
            </div>
          </section>
  );
}
