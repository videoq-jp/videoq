import type { VideoList as VideoListType } from '@/lib/api';
import { VideoCard } from './VideoCard';
import { useTranslation } from 'react-i18next';
import { BrowseGrid } from '../browse/BrowseCard';

interface VideoListProps {
  videos: VideoListType[];
}

export function VideoList({ videos }: VideoListProps) {
  const { t } = useTranslation();

  if (videos.length === 0) {
    return (
      <div className="border-t border-solid-gray-420 py-12 text-solid-gray-700">
        <p className="text-std-17B-170">{t('videos.list.noVideos')}</p>
        <p className="mt-1 text-std-17N-170 text-solid-gray-600">
          {t('videos.list.noVideosHint')}
        </p>
      </div>
    );
  }

  return (
    <BrowseGrid>
      {videos.map((video) => (
        <li key={video.id} className="min-w-0">
          <VideoCard video={video} variant="browse" />
        </li>
      ))}
    </BrowseGrid>
  );
}
