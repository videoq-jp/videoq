'use client';
import { CourseQaPanel } from '../components/video/qa/CourseQaPanel';
import { SharedInteractionIsland, type SharedIslandProps } from './SharedInteractionIsland';
export type SharedCourseQaIslandProps = SharedIslandProps & {
  active: boolean; videoId?: number; videoTitle?: string; onVideoPlay: (id: number, time: string) => void;
};
export default function SharedCourseQaIsland(props: SharedCourseQaIslandProps) {
  return <SharedInteractionIsland {...props}>{admitted => <CourseQaPanel courseId={props.courseId} shareSlug={props.slug}
    videoId={props.videoId} videoTitle={props.videoTitle} active={props.active && admitted} admitted={admitted}
    onVideoPlay={(id, time) => { if (admitted) props.onVideoPlay(id, time); }} />}</SharedInteractionIsland>;
}
