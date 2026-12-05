import { VideoLibrarySortView, type LibrarySortLabels } from './VideoLibrarySortView';
import { LIBRARY_ORDERINGS, type LibraryOrdering } from '@/lib/video-library-parameters';

export function VideoLibrarySort({ value, onChange, labels }: {
  value: LibraryOrdering; onChange: (value: LibraryOrdering) => void; labels: LibrarySortLabels;
}) {
  return <VideoLibrarySortView labels={labels} value={value} onChange={event => {
    const ordering = LIBRARY_ORDERINGS.find(item => item === event.currentTarget.value);
    if (ordering) onChange(ordering);
  }} />;
}
