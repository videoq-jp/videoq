'use client';
import { CourseQaPanel } from '../components/video/qa/CourseQaPanel';
import { SharedInteractionIsland, type SharedIslandProps } from './SharedInteractionIsland';
import { SharedQaPresentation } from './SharedQaPresentation';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/config';
export type SharedCourseQaIslandProps = SharedIslandProps & {
  active: boolean; videoId?: number; videoTitle?: string; onVideoPlay: (id: number, time: string) => void;
};
export default function SharedCourseQaIsland(props: SharedCourseQaIslandProps) {
  return <SharedInteractionIsland {...props}>{admitted => <CourseQaPanel courseId={props.courseId} shareSlug={props.slug}
    videoId={props.videoId} videoTitle={props.videoTitle} active={props.active && admitted} admitted={admitted}
    present={(view, phase) => <SharedQaPresentation enabled={phase !== 'paused'}><I18nextProvider i18n={i18n}>{view}</I18nextProvider></SharedQaPresentation>}
    onVideoPlay={(id, time) => { if (admitted) props.onVideoPlay(id, time); }} />}</SharedInteractionIsland>;
}
