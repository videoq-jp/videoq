import type { JSX } from 'react';
import type { VideoInCourse } from '@videoq/trpc';

export type PreparedCourseVideo = {
  kind: 'placeholder' | 'youtube' | 'file' | 'missing';
  playback: Pick<VideoInCourse, 'id' | 'source_type'> | null;
  media: JSX.Element; heading: JSX.Element; overview: JSX.Element;
};
