import type { PreparedCourseVideo } from '../rsc/course-selection-contract';
import type { TFunction } from 'i18next';
import type { VideoInCourse } from '@videoq/trpc';
import { CourseOverviewView } from '../components/video/CourseOverviewView';
import { ViewerPlayerHeading } from '../components/video/ViewerPlayerHeading';
import { API_URL } from '../lib/apiConfig';
import { features } from '../lib/deployment';
import { requestScope } from './request-scope.server';

/** Native prepared elements; the Client player adds only refs, events and seek state. */
export function courseVideoPresentation(video: VideoInCourse | null, courseDescription: string, t: TFunction, capabilities = { youtubeEnabled: features.youtube }): PreparedCourseVideo {
  const title = video?.title ?? t('videos.courseDetail.playerPlaceholder');
  const scope = requestScope();
  const api = new URL(API_URL, scope.runtime.publicOrigin ?? scope.request.url);
  const fileUrl = (file: string) => /^https?:\/\//.test(file) ? file : file.startsWith('/') ? `${api.origin}${file}` : `${api.origin}${api.pathname.replace(/\/$/, '')}/${file}`;
  const kind: 'placeholder' | 'youtube' | 'file' | 'missing' = !video ? 'placeholder' : capabilities.youtubeEnabled && video.source_type === 'youtube' && video.youtube_embed_url ? 'youtube' : video.file ? 'file' : 'missing';
  const media = kind === 'youtube' && video ? <iframe key={`${video.id}-0`} className="w-full h-full" src={video.youtube_embed_url!} title={title}
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
    : kind === 'file' && video ? <video key={video.id} controls className="w-full h-full object-contain" src={fileUrl(video.file!)}>{t('common.messages.browserNoVideoSupport')}</video>
      : kind === 'missing' ? <p className="text-solid-gray-200 text-std-17N-170">{t('videos.courseDetail.videoNoFile')}</p>
        : <p className="text-solid-gray-200 text-std-17N-170 text-center px-4">{t('videos.courseDetail.playerPlaceholder')}</p>;
  return {
    kind, playback: video ? { id: video.id, source_type: video.source_type } : null, media,
    heading: <ViewerPlayerHeading title={title} />,
    overview: video?.description || courseDescription ? <CourseOverviewView videoDescription={video?.description} courseDescription={courseDescription}
      overviewLabel={t('videos.shared.overview')} courseLabel={t('videos.shared.aboutCourse')} /> : <p className="text-solid-gray-600">{t('qa.noOverview')}</p>,
  };
}
