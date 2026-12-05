import { VideoLibrarySortView, type LibrarySortLabels } from './VideoLibrarySortView';
export type { LibrarySortLabels } from './VideoLibrarySortView';
import { LIBRARY_ORDERINGS, type LibraryOrdering } from '@/lib/video-library-parameters';

export function VideoLibrarySort({ value, onChange, labels }: {
  value: LibraryOrdering; onChange: (value: LibraryOrdering) => void; labels: LibrarySortLabels;
  /** Accepted by the retained, undeployed renderer source; native select has no open state. */
  defaultOpen?: boolean; restoreFocus?: boolean;
}) {
  return <VideoLibrarySortView labels={labels} value={value} onChange={event => {
    const ordering = LIBRARY_ORDERINGS.find(item => item === event.currentTarget.value);
    if (ordering) onChange(ordering);
  }} />;
}
