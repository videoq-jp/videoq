import type { PreparedCourseVideo } from '../rsc/course-selection-contract';
import type { TFunction } from 'i18next';
import type { VideoInCourse } from '@videoq/trpc';
import { PUBLIC_DEMO_SHARE_SLUG } from '@videoq/trpc/public-demo';
import { CourseOverviewView } from '../components/video/CourseOverviewView';
import { ViewerPlayerHeading } from '../components/video/ViewerPlayerHeading';
import { API_URL } from '../lib/apiConfig';
import { features } from '../lib/deployment';
import { requestScope } from './request-scope.server';

/** Native prepared elements; the Client player adds only refs, events and seek state. */
export function courseVideoPresentation(video: VideoInCourse | null, courseDescription: string, t: TFunction, capabilities = { youtubeEnabled: features.youtube }): PreparedCourseVideo {
  return prepareVideo(video, courseDescription, t, capabilities);
}

/** The shared capability belongs only on API media, never external signed URLs. */
export function sharedCourseVideoPresentation(video: VideoInCourse | null, courseDescription: string, t: TFunction, shareSlug: string): PreparedCourseVideo {
  return prepareVideo(video, courseDescription, t, { youtubeEnabled: true, shareSlug });
}

function prepareVideo(video: VideoInCourse | null, courseDescription: string, t: TFunction, capabilities: { youtubeEnabled: boolean; shareSlug?: string }): PreparedCourseVideo {
  const shared = capabilities.shareSlug !== undefined;
  const label = shared ? 'videos.shared' : 'videos.courseDetail';
  const title = video?.title ?? t(`${label}.playerPlaceholder`);
  const scope = requestScope();
  const api = new URL(API_URL, scope.runtime.publicOrigin ?? scope.request.url);
  const fileUrl = (file: string) => {
    const absolute = /^https?:\/\//.test(file) ? file : file.startsWith('/') ? `${api.origin}${file}` : `${api.origin}${api.pathname.replace(/\/$/, '')}/${file}`;
    if (!shared) return absolute;
    try {
      const url = new URL(absolute);
      if (url.origin === api.origin) { url.searchParams.set('share_slug', capabilities.shareSlug!); return url.href; }
    } catch { /* Match the original shared URL fallback without altering external signatures. */ }
    return absolute;
  };
  const readableDescription = (description?: string) => capabilities.shareSlug === PUBLIC_DEMO_SHARE_SLUG
    ? description?.replace(/^\[videoq-campus-basics-v1\]\s*/, '').replace(/^\S+ sha256:[a-f0-9]{64}$/, '') : description;
  const videoDescription = readableDescription(video?.description), description = readableDescription(courseDescription);
  const kind: 'placeholder' | 'youtube' | 'file' | 'missing' = !video ? 'placeholder' : capabilities.youtubeEnabled && video.source_type === 'youtube' && video.youtube_embed_url ? 'youtube' : video.file ? 'file' : 'missing';
  const media = kind === 'youtube' && video ? <iframe key={`${video.id}-0`} className="w-full h-full" src={video.youtube_embed_url!} title={title}
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
    : kind === 'file' && video ? <video key={video.id} controls className="w-full h-full object-contain" src={fileUrl(video.file!)}>{t('common.messages.browserNoVideoSupport')}</video>
      : kind === 'missing' ? <p className="text-solid-gray-200 text-std-17N-170">{t(`${label}.videoNoFile`)}</p>
        : <p className="text-solid-gray-200 text-std-17N-170 text-center px-4">{t(`${label}.playerPlaceholder`)}</p>;
  return {
    kind, playback: video ? { id: video.id, source_type: video.source_type } : null, media,
    heading: <ViewerPlayerHeading title={title} />,
    overview: videoDescription || description ? <CourseOverviewView videoDescription={videoDescription} courseDescription={description}
      overviewLabel={t('videos.shared.overview')} courseLabel={t('videos.shared.aboutCourse')} /> : <p className="text-solid-gray-600">{t('qa.noOverview')}</p>,
  };
}
