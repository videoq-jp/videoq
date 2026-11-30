'use client';
import { PreparedCourseSelection, type PreparedSelectionProps } from './PreparedCourseSelection';
import { useSharedCourseAdmission, useSharedCoursePause, type SharedCourseScope } from './shared-course-admission';

type Props = Omit<PreparedSelectionProps, 'identity' | 'admitted' | 'subscribePause'> & SharedCourseScope;
export function SharedCourseSelection(props: Props) {
  const admitted = useSharedCourseAdmission(props.slug, props.courseId, props.locale);
  const subscribePause = useSharedCoursePause();
  return <PreparedCourseSelection key={JSON.stringify([props.slug, props.courseId, props.locale, props.action, props.videos.length === 0])}
    {...props} admitted={admitted} subscribePause={subscribePause} identity={{ kind: 'shared', slug: props.slug }} />;
}
