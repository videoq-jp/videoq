import type { CourseListItem } from '@videoq/trpc';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { ArrowDown, ArrowRight, ArrowUp, GripVertical } from '../components/video/CourseIcons';
import { partitionCourseAccess } from '../application/course-editing';
import { VideoCourseRowView, VideoCourseCount, VideoCourseMemberBadge } from '../components/video/VideoCourseRowView';
import { COURSE_TITLE_BUTTON_CLASS, courseTitleContent } from '../components/video/course-title-presentation';
import { ButtonView } from '../components/ui/button-view';
import { MenuListItem } from '../components/ui/menu-list';
import { localizedPath } from '../lib/seo';
import { CourseDragHandle, CourseMoveButton, CourseOpenButton, CourseTitleButton, type PreparedCourseRow } from './CourseOrdering';

/** Presentation stays on the server; only IDs and prepared elements cross the boundary. */
export function serverCourseRows(courses: CourseListItem[], locale: 'ja' | 'en', t: TFunction): { owned: PreparedCourseRow[]; joined: PreparedCourseRow[] } {
  const { ownedCourses, joinedCourses } = partitionCourseAccess(courses);
  // Reuse immutable presentation elements within this render, never between users.
  const titleTemplate = <button type="button" className={COURSE_TITLE_BUTTON_CLASS}>{courseTitleContent()}</button>;
  const moveButtons = {
    up: <ButtonView type="button" variant="outline" size="xs" className="min-w-0 w-8 px-0"><ArrowUp className="h-4 w-4" /></ButtonView>,
    down: <ButtonView type="button" variant="outline" size="xs" className="min-w-0 w-8 px-0"><ArrowDown className="h-4 w-4" /></ButtonView>,
  };
  const openButton = <ButtonView type="button" variant="solid" size="xs" className="min-w-0 w-8 px-0"><ArrowRight className="h-4 w-4" /></ButtonView>;
  const dragHandle = <CourseDragHandle><button type="button"
    className="app-focus inline-flex min-h-11 min-w-11 shrink-0 touch-none items-center justify-center rounded-4 text-solid-gray-600 cursor-grab active:cursor-grabbing aria-disabled:cursor-wait aria-disabled:text-solid-gray-420"
    aria-label={t('videos.courses.dragHandle')}><GripVertical className="h-5 w-5" aria-hidden="true" /></button></CourseDragHandle>;
  const memberBadge = <VideoCourseMemberBadge label={t('videos.courses.memberBadge')} />;
  const counts = new Map<number, ReactNode>();
  const countBadge = (count: number) => {
    if (!counts.has(count)) counts.set(count, <VideoCourseCount label={t('videos.courses.videoCount', { count })} />);
    return counts.get(count);
  };
  const row = (course: CourseListItem, owned: boolean): PreparedCourseRow => {
    const to = localizedPath(`/videos/courses/${course.id}`, locale);
    return { id: course.id, content: <MenuListItem className="border-b border-solid-gray-200">
      <VideoCourseRowView name={course.name} description={course.description || t('common.messages.noDescription')}
        videoCountLabel={t('videos.courses.videoCount', { count: course.video_count })}
        memberLabel={owned ? undefined : t('videos.courses.memberBadge')} videoCountContent={countBadge(course.video_count)} memberContent={owned ? undefined : memberBadge}
        open={() => <CourseTitleButton to={to} name={course.name} description={course.description || t('common.messages.noDescription')}>{titleTemplate}</CourseTitleButton>}
        dragHandle={owned && dragHandle}
        actions={<>
          {owned && <>
            <CourseMoveButton direction="up" label={t('videos.courses.moveUp', { name: course.name })}>{moveButtons.up}</CourseMoveButton>
            <CourseMoveButton direction="down" label={t('videos.courses.moveDown', { name: course.name })}>{moveButtons.down}</CourseMoveButton>
          </>}
          <CourseOpenButton to={to} label={t('videos.courses.open', { name: course.name })}>{openButton}</CourseOpenButton>
        </>}
      />
    </MenuListItem> };
  };
  return { owned: ownedCourses.map(course => row(course, true)), joined: joinedCourses.map(course => row(course, false)) };
}
