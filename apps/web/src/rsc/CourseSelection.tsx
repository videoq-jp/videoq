'use client';
import { PreparedCourseSelection, type CourseSelectionProps } from './PreparedCourseSelection';
import { useSessionAdmission } from './session-admission';
export { PreparedCourseSelection, CourseHeadingSlot, CourseMediaSlot, CourseOverviewSlot, CourseSelectionStatus, useCourseSelection } from './PreparedCourseSelection';
export type { PreparedSelectionProps } from './PreparedCourseSelection';

/** A new verified owner/course/locale owns a completely new fetcher and media lifetime. */
export function CourseSelection(props: CourseSelectionProps) {
  const admitted = useSessionAdmission(props.subject);
  return <PreparedCourseSelection key={JSON.stringify([props.subject, props.courseId, props.action, props.videos.length === 0])} {...props} admitted={admitted} identity={{ kind: 'private', subject: props.subject }} />;
}
