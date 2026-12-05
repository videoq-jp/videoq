import type { ReactNode } from 'react';
import { LibrarySearchForm } from './LibrarySearchForm';
import { Button } from '@/components/ui/button';
import { ButtonView } from '@/components/ui/button-view';
import { Label } from '@/components/ui/label';
import { BrowseTagChoice } from '../browse/BrowseTagChoice';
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
              <LibrarySearchForm label={labels.searchPlaceholder} submitLabel={labels.searchSubmit} value={searchQuery} hiddenFields={hiddenFields} icon={searchIcon} onSubmit={onSearchSubmit} />

            {(searchQuery !== '' || statusFilter !== 'all' || selectedTagIds.length > 0) && <p className="mt-4 text-std-16N-170">{labels.activeFilters}: {Number(searchQuery !== '') + Number(statusFilter !== 'all') + selectedTagIds.length}</p>}
            <div className="mt-4">
            <BrowseDisclosure title={labels.details}>
            <div className="mb-4 flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:flex-nowrap">
              <Label htmlFor="videos-sort" size="sm" className="whitespace-nowrap">{labels.sortLabel}</Label>
              {sortControl}
            </div>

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
                        <BrowseTagChoice tag={tag} selected={isSelected} onToggle={onTagToggle} />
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
