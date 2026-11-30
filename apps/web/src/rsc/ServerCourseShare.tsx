import { courseDialogFallbacks } from './server-course-dialog-fallbacks';
import { CourseOperations, CourseDialog, CourseDialogButton } from './CourseDetailControls';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { MenuListItem, MenuListItemButton } from '../components/ui/menu-list';
import { Share2 } from '../components/video/CourseIcons';
export function ServerCourseShare({ subject, courseId, locale, canManage, t, children }: {
  subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; t: TFunction; children: ReactNode;
}) {
  return <CourseOperations subject={subject} courseId={courseId} locale={locale}><CourseDialog kind="share" subject={subject} courseId={courseId} locale={locale} canManage={canManage}
    {...courseDialogFallbacks(t)}>
    {children}
  </CourseDialog></CourseOperations>;
}
export const CourseShareButton = CourseDialogButton;

export function ServerCourseShareMenuItem({ t }: { t: TFunction }) {
  return <MenuListItem><CourseDialogButton kind="share" template={<MenuListItemButton type="box" size="regular" >
    <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{t('videos.courseDetail.shareOpen')}</span>
  </MenuListItemButton>} /></MenuListItem>;
}
