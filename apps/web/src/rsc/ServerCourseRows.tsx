import type { CourseListItem } from '@videoq/trpc';
import type { TFunction } from 'i18next';
import { ArrowDown, ArrowRight, ArrowUp, GripVertical } from 'lucide-react';
import { partitionCourseAccess } from '../application/course-editing';
import { VideoCourseRowView } from '../components/video/VideoCourseRowView';
import { ButtonView } from '../components/ui/button-view';
import { MenuListItem } from '../components/ui/menu-list';
import { localizedPath } from '../lib/seo';
import { CourseDragHandle, CourseMoveButton, CourseOpenButton, type PreparedCourseRow } from './CourseOrdering';

/** Presentation stays on the server; only IDs and prepared elements cross the boundary. */
export function serverCourseRows(courses: CourseListItem[], locale: 'ja' | 'en', t: TFunction): { owned: PreparedCourseRow[]; joined: PreparedCourseRow[] } {
  const { ownedCourses, joinedCourses } = partitionCourseAccess(courses);
  const row = (course: CourseListItem, owned: boolean): PreparedCourseRow => {
    const to = localizedPath(`/videos/courses/${course.id}`, locale);
    return { id: course.id, content: <MenuListItem className="border-b border-solid-gray-200">
      <VideoCourseRowView name={course.name} description={course.description || t('common.messages.noDescription')}
        videoCountLabel={t('videos.courses.videoCount', { count: course.video_count })}
        memberLabel={owned ? undefined : t('videos.courses.memberBadge')}
        open={(content, className) => <CourseOpenButton to={to}><button type="button" className={className}>{content}</button></CourseOpenButton>}
        dragHandle={owned && <CourseDragHandle><button type="button"
          className="app-focus inline-flex min-h-11 min-w-11 shrink-0 touch-none items-center justify-center rounded-4 text-solid-gray-600 cursor-grab active:cursor-grabbing aria-disabled:cursor-wait aria-disabled:text-solid-gray-420"
          aria-label={t('videos.courses.dragHandle')}><GripVertical className="h-5 w-5" aria-hidden="true" /></button></CourseDragHandle>}
        actions={<>
          {owned && <>
            <CourseMoveButton direction="up"><ButtonView type="button" variant="outline" size="xs" aria-label={t('videos.courses.moveUp', { name: course.name })} className="min-w-0 w-8 px-0"><ArrowUp className="h-4 w-4" /></ButtonView></CourseMoveButton>
            <CourseMoveButton direction="down"><ButtonView type="button" variant="outline" size="xs" aria-label={t('videos.courses.moveDown', { name: course.name })} className="min-w-0 w-8 px-0"><ArrowDown className="h-4 w-4" /></ButtonView></CourseMoveButton>
          </>}
          <CourseOpenButton to={to}><ButtonView type="button" variant="solid" size="xs" aria-label={t('videos.courses.open', { name: course.name })} className="min-w-0 w-8 px-0"><ArrowRight className="h-4 w-4" /></ButtonView></CourseOpenButton>
        </>}
      />
    </MenuListItem> };
  };
  return { owned: ownedCourses.map(course => row(course, true)), joined: joinedCourses.map(course => row(course, false)) };
}
