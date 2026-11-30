import { courseDialogFallbacks } from './server-course-dialog-fallbacks';
import { CourseOperations, CourseDialog, CourseDialogButton } from './CourseDetailControls';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { MenuListItem, MenuListItemButton } from '../components/ui/menu-list';
import { BarChart3 } from '../components/video/CourseIcons';
export function ServerCourseDashboard({ subject, courseId, locale, canManage, t, children }: {
  subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; t: TFunction; children: ReactNode;
}) {
  return <CourseOperations subject={subject} courseId={courseId} locale={locale}><CourseDialog kind="dashboard" subject={subject} courseId={courseId} locale={locale} canManage={canManage}
    {...courseDialogFallbacks(t)}>
    {children}
  </CourseDialog></CourseOperations>;
}

export function ServerCourseDashboardMenuItem({ t }: { t: TFunction }) {
  return <MenuListItem><CourseDialogButton kind="dashboard" template={<MenuListItemButton type="box" size="regular" >
    <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{t('dashboard.button')}</span>
  </MenuListItemButton>} /></MenuListItem>;
}
