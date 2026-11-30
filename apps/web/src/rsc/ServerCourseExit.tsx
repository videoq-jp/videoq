import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { CourseOperations } from './CourseOperations';
import { CourseExit, CourseExitButton, CourseExitError, CourseExitErrorText, CourseExitRetry } from './CourseExit';
import { MenuListItem, MenuListItemButton } from '../components/ui/menu-list';
import { ButtonView } from '../components/ui/button-view';
import { InlineSpinner } from '../components/common/InlineSpinner';
import { ErrorMessageView } from '../components/auth/ErrorMessageView';
import { Trash2, LogOut } from '../components/video/CourseIcons';
import { localizedPath } from '../lib/seo';
export function ServerCourseExit({ subject, courseId, locale, canManage, name, t, children }: {
  subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; name: string; t: TFunction; children: ReactNode;
}) {
  return <CourseOperations subject={subject} courseId={courseId} locale={locale}><CourseExit subject={subject} courseId={courseId} locale={locale} canManage={canManage}
    listHref={localizedPath('/videos/courses', locale)} confirmations={{
      delete: { title: t('confirmations.deleteCourse'), confirmLabel: t('common.actions.delete'), variant: 'danger' },
      leave: { title: t('confirmations.leaveCourse', { name }), description: t('confirmations.leaveCourseDescription'), confirmLabel: t('videos.courseDetail.leave'), variant: 'danger' },
    }} messages={{ delete: t('videos.courseDetail.deleteError'), leave: t('videos.courseDetail.leaveError'), navigation: t('common.messages.connectionFailed') }}>
    {children}
  </CourseExit></CourseOperations>;
}
export function ServerCourseDeleteMenuItem({ t }: { t: TFunction }) {
  const button = (pending: boolean) => <MenuListItemButton type="box" size="regular" title={t('videos.courseDetail.delete')} className="text-error-1 hover:bg-red-50">
    {pending ? <InlineSpinner className="h-4 w-4 shrink-0" /> : <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />}<span>{t('videos.courseDetail.delete')}</span>
  </MenuListItemButton>;
  return <MenuListItem className="mt-1 border-t border-solid-gray-200 pt-1"><CourseExitButton action="delete" template={button(false)} busy={button(true)} /></MenuListItem>;
}
export function ServerCourseLeaveButton({ t }: { t: TFunction }) {
  const button = (pending: boolean) => <ButtonView type="button" variant="outline" size="sm" aria-label={t('videos.courseDetail.leave')} className="min-w-9 px-2.5 sm:min-w-20 sm:px-3 bg-white text-key-900">
    {pending ? <InlineSpinner className="h-3.5 w-3.5" /> : <LogOut className="h-3.5 w-3.5" />}<span className="inline">{t('videos.courseDetail.leave')}</span>
  </ButtonView>;
  return <CourseExitButton action="leave" template={button(false)} busy={button(true)} />;
}
export function ServerCourseExitError({ t }: { t: TFunction }) {
  return <CourseExitError><div className="shrink-0"><ErrorMessageView heading={<CourseExitErrorText />} /></div>
    <CourseExitRetry template={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>} />
  </CourseExitError>;
}
