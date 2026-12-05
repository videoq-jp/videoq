import type { CourseListItem } from '@videoq/trpc';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { ArrowDown, ArrowUp, GripVertical } from '../components/video/CourseIcons';
import { partitionCourseAccess } from '../application/course-editing';
import { VideoCourseCount, VideoCourseMemberBadge, VideoCourseSharingBadge } from '../components/video/VideoCourseRowView';
import { BrowseDisclosure } from '../components/browse/BrowseDisclosure';
import { BrowseCourseCard } from '../components/browse/BrowseCourseCard';
import { ApplicationLink } from './ApplicationLink';
import { ButtonView } from '../components/ui/button-view';
import { localizedPath } from '../lib/seo';
import { CourseDragHandle, CourseMoveButton, CourseOrderNotice, type PreparedCourseRow } from './CourseOrdering';

/** Presentation stays on the server; only IDs and prepared elements cross the boundary. */
export function serverCourseRows(courses: CourseListItem[], locale: 'ja' | 'en', t: TFunction): { owned: PreparedCourseRow[]; joined: PreparedCourseRow[] } {
  const { ownedCourses, joinedCourses } = partitionCourseAccess(courses);
  // Reuse immutable presentation elements within this render, never between users.
  const moveButtons = {
    up: <ButtonView type="button" variant="outline" size="md"><ArrowUp className="h-4 w-4" aria-hidden="true" />{t('videos.courses.moveEarlier')}</ButtonView>,
    down: <ButtonView type="button" variant="outline" size="md"><ArrowDown className="h-4 w-4" aria-hidden="true" />{t('videos.courses.moveLater')}</ButtonView>,
  };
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
    return { id: course.id, content: <li className="min-w-0">
      <BrowseCourseCard preview={course.preview_video} title={course.name} primaryLink={<ApplicationLink to={to} />} description={course.description || t('common.messages.noDescription')}
        sharing={typeof course.sharing_enabled === 'boolean' ? <VideoCourseSharingBadge label={t(course.sharing_enabled ? 'videos.courses.publicShare' : 'videos.courses.noPublicShare')} /> : undefined}
        count={countBadge(course.video_count)} member={owned ? undefined : memberBadge}
        actions={owned && ownedCourses.length > 1 ? <BrowseDisclosure title={t('videos.courses.orderOptions')}>
          <div className="flex flex-wrap items-center gap-4">
            {dragHandle}
            <CourseMoveButton direction="up" label={t('videos.courses.moveUp', { name: course.name })}>{moveButtons.up}</CourseMoveButton>
            <CourseMoveButton direction="down" label={t('videos.courses.moveDown', { name: course.name })}>{moveButtons.down}</CourseMoveButton>
          </div>
          <CourseOrderNotice labels={{ first: t('videos.courses.orderFirst'), last: t('videos.courses.orderLast'), saving: t('videos.courses.orderSaving') }}><p className="mt-2 text-std-16N-170 text-solid-gray-700" /></CourseOrderNotice>
        </BrowseDisclosure> : undefined}
      />
    </li> };
  };
  return { owned: ownedCourses.map(course => row(course, true)), joined: joinedCourses.map(course => row(course, false)) };
}
