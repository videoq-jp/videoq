import { lazy, Suspense } from 'react';
import type { Video } from '@/lib/api';

const Recovery = lazy(() => import('./YoutubeRecoveryContent'));

/** Failure-only guidance and retry controls stay out of the normal detail bundle. */
export function YoutubeRecovery({ video }: { video: Video }) {
  if (video.source_type !== 'youtube' || video.status !== 'error') return null;
  return <Suspense fallback={null}><Recovery video={video} /></Suspense>;
}
