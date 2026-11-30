import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { VideoInCourse } from '../lib/api';
import { CourseVideoRowView, CourseVideoTitleView } from '../components/video/course-detail/CourseVideoRowView';
import { courseVideoRowClass } from '../components/video/course-detail/course-video-row-presentation';
import { CourseVideoListView, CourseVideoListEmptyView } from '../components/video/course-detail/CourseVideoListView';
import { StatusBadgeView } from '../components/common/StatusBadgeView';
import { InlineSpinner } from '../components/common/InlineSpinner';
import { ButtonView } from '../components/ui/button-view';
import { ChipLabel } from '../components/ui/chip-label';
import { GripVertical, Trash2, Plus } from '../components/video/CourseIcons';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { MessageAlert } from '../components/common/MessageAlert';
import { CourseOperations } from './CourseOperations';
import { CourseLibraryPicker, CourseLibraryPickerRetry, CourseLibraryPickerCancel } from './CourseLibraryPicker';
import { getVideoDisplayStatus, getStatusLabel } from '../lib/utils/video';
import { CourseVideos, CourseVideoRows, CourseVideoTitle, CourseVideoDrag, CourseVideoRemove, CourseVideoAdd } from './CourseVideos';

/** Only IDs and prepared original rows cross the Client boundary. The original add triggers load their dialog only on activation. */
export function ServerCourseVideos({ subject, courseId, locale, videos, canManage, t }: {
  subject: string; courseId: number; locale: 'ja' | 'en'; videos: VideoInCourse[]; canManage: boolean; t: TFunction;
}) {
  const badges = new Map<string, ReactNode>();
  const removal = <ButtonView type="button" variant="text" size="xs" aria-label={t('videos.courseDetail.removeFromCourse')} className="min-w-0 shrink-0 p-1.5 text-error-1 hover:bg-red-50"><Trash2 className="w-3.5 h-3.5" /></ButtonView>;
  const spinner = <InlineSpinner className="h-3.5 w-3.5" />;
  const rows = videos.map(video => {
    const status = getVideoDisplayStatus(video);
    if (!badges.has(status)) badges.set(status, <StatusBadgeView status={status} label={t(getStatusLabel(status))} size="xs" className="mt-1 ml-0" />);
    const badge = badges.get(status);
    return { id: video.id, content: CourseVideoRowView({ title: video.title, isSelected: false, status: null,
      titleControl: <CourseVideoTitle active={<CourseVideoTitleView title={video.title} isSelected>{badge}</CourseVideoTitleView>} inactive={<CourseVideoTitleView title={video.title} isSelected={false}>{badge}</CourseVideoTitleView>} />,
      dragHandle: canManage && <CourseVideoDrag template={<button type="button" aria-label={`${t('videos.courses.dragHandle')}: ${video.title}`}
        className="app-focus inline-flex min-h-11 min-w-11 shrink-0 touch-none items-center justify-center rounded-4 text-solid-gray-600 cursor-grab active:cursor-grabbing aria-disabled:cursor-wait aria-disabled:text-solid-gray-420"><GripVertical className="h-5 w-5" aria-hidden="true" /></button>} />,
      removal: canManage && <CourseVideoRemove template={removal} spinner={spinner} /> }) };
  });
  const add = <CourseVideoAdd template={<ButtonView type="button" variant="outline" size="sm" aria-label={t('videos.courseDetail.pickFromLibrary')} className="ml-auto min-w-9 shrink-0 px-2.5"><Plus className="h-3.5 w-3.5" /></ButtonView>} />;
  const emptyAdd = <CourseVideoAdd template={<ButtonView type="button" variant="outline" size="sm">{t('videos.courseDetail.pickFromLibrary')}</ButtonView>} />;
  const cancel = <CourseLibraryPickerCancel template={<ButtonView type="button" variant="outline" size="sm">{t('common.actions.cancel')}</ButtonView>} />;
  const list = <div className="flex-1 space-y-2 overflow-y-auto p-3" />;
  const empty = <div className="flex-1 space-y-2 overflow-y-auto p-3"><CourseVideoListEmptyView message={t('videos.courseDetail.videoListEmpty')}
    hint={canManage ? t('videos.courseDetail.videoListEmptyHint') : undefined} add={emptyAdd} /></div>;
  return <CourseOperations subject={subject} courseId={courseId} locale={locale}><CourseLibraryPicker subject={subject} courseId={courseId} locale={locale} canManage={canManage}
    loading={<div className="space-y-3"><InlineLoadingView label={t('common.messages.loading')} />{cancel}</div>}
    failure={<div className="space-y-3"><MessageAlert type="error" message={t('common.messages.pageLoadFailed')} /><div className="flex gap-3">
      <CourseLibraryPickerRetry template={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>} />{cancel}</div></div>}>
    <CourseVideos subject={subject} courseId={courseId} locale={locale} canManage={canManage} rows={rows} list={list} empty={empty}
    rowClasses={{ idle: courseVideoRowClass(false), selected: courseVideoRowClass(true), dragging: courseVideoRowClass(false, true), selectedDragging: courseVideoRowClass(true, true) }}
    messages={{ confirmRemove: t('videos.courseDetail.removeVideoConfirm'), removeError: t('videos.courseDetail.removeVideoError'), reorderError: t('videos.courseDetail.orderUpdateError') }}>
    <CourseVideoListView count={<ChipLabel variant="filled-1" color="gray" className="min-h-0 shrink-0 text-oln-14N-100">{t('videos.courseDetail.videoCount', { count: videos.length })}</ChipLabel>} add={canManage ? add : undefined}>
      <CourseVideoRows />
    </CourseVideoListView>
  </CourseVideos></CourseLibraryPicker></CourseOperations>;
}
