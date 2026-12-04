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

export function VideoLibraryToolbar({ labels, searchQuery, searchIcon, sortControl, statusFilter, selectedTagIds, tags, tagManagement, onSearchChange, onStatusChange, onTagToggle, onClear }: {
  labels: LibraryToolbarLabels; searchQuery: string; searchIcon?: ReactNode; sortControl: ReactNode; statusFilter: StatusFilter;
  selectedTagIds: number[]; tags: { id: number; name: string; color: string; video_count?: number }[]; tagManagement: ReactNode;
  onSearchChange?: (value: string) => void;
  onStatusChange?: (value: StatusFilter) => void; onTagToggle?: (id: number) => void; onClear?: () => void;
}) {
  const StatusButton = onStatusChange ? Button : ButtonView;
  return (
          <section className="mb-6 min-w-0">
            <div className="flex flex-col lg:flex-row gap-6">
              <div className="relative min-w-0 flex-grow">
                {searchIcon ?? <VideoLibrarySearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-solid-gray-600 w-4 h-4 z-10" />}
                <Input
                  className="pl-12"
                  blockSize="md"
                  aria-label={labels['searchPlaceholder']}
                  name="q"
                  type="search"
                  {...(onSearchChange ? { value: searchQuery, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onSearchChange(e.target.value) } : { defaultValue: searchQuery })}
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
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
                            'max-w-full rounded-8 transition-opacity focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-black focus-visible:ring-2 focus-visible:ring-yellow-300',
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
