import { requestScope } from '../server/request-scope.server';
// Static icon geometry from lucide-react (ISC); appearance matches the existing controls.
import type { TFunction } from 'i18next';
import type { LibraryParameters } from '../lib/video-library-parameters';
import { LIBRARY_TOOLBAR_LABELS, type LibraryToolbarLabels } from '../lib/video-library-labels';
import { VideoLibraryToolbar } from '../components/video/VideoLibraryToolbar';
import { VideoLibrarySortTrigger } from '../components/video/VideoLibrarySortTrigger';
import { LibraryControls } from './LibraryControls';
import { LibrarySort } from './LibrarySort';
import { ServerLibraryAction } from './ServerLibraryAction';

export function ServerLibraryControls({ query, tags, inputValue, t }: {
  query: LibraryParameters; inputValue: string; tags: { id: number; name: string; color: string; video_count?: number }[]; t: TFunction;
}) {
  const sortLabels = { uploadedDesc: t('videos.list.sort.uploadedDesc'), uploadedAsc: t('videos.list.sort.uploadedAsc'), titleAsc: t('videos.list.sort.titleAsc') };
  const sortLabel = query.ordering === 'uploaded_at_asc' ? sortLabels.uploadedAsc : query.ordering === 'title_asc' ? sortLabels.titleAsc : sortLabels.uploadedDesc;
  return <LibraryControls query={query} inputValue={inputValue}>
    <VideoLibraryToolbar hiddenFields={[...new URL(requestScope().request.url).searchParams].filter(([key]) => key !== 'q' && key !== 'page')} labels={Object.fromEntries(LIBRARY_TOOLBAR_LABELS.map(key => [key, t(`videos.list.${key}`)])) as LibraryToolbarLabels} searchQuery={inputValue} statusFilter={query.status} selectedTagIds={query.tags} tags={tags}
      sortControl={<LibrarySort value={query.ordering} labels={sortLabels} failureLabel={t('common.messages.connectionFailed')}><VideoLibrarySortTrigger label={sortLabel} /></LibrarySort>}
      tagManagement={<ServerLibraryAction kind="tags" label={t('videos.list.manageTags')} className="ml-2" />}
    />
  </LibraryControls>;
}
