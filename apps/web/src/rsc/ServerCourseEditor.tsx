import { courseDialogFallbacks } from './server-course-dialog-fallbacks';
import { CourseOperations, CourseDialog, CourseDialogButton } from './CourseDetailControls';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { MenuListItem, MenuListItemButton } from '../components/ui/menu-list';
import { Pencil } from '../components/video/CourseIcons';
export function ServerCourseEditor({ subject, courseId, locale, canManage, t, children }: {
  subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; t: TFunction; children: ReactNode;
}) {
  return <CourseOperations subject={subject} courseId={courseId} locale={locale}><CourseDialog kind="edit" subject={subject} courseId={courseId} locale={locale} canManage={canManage}
    {...courseDialogFallbacks(t)}>
    {children}
  </CourseDialog></CourseOperations>;
}
export const CourseEditorButton = CourseDialogButton;

export function ServerCourseEditMenuItem({ t }: { t: TFunction }) {
  return <MenuListItem><CourseDialogButton kind="edit" template={<MenuListItemButton type="box" size="regular" title={t('videos.courseDetail.editTitle')}>
    <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{t('videos.courseDetail.editTitle')}</span>
  </MenuListItemButton>} /></MenuListItem>;
}
