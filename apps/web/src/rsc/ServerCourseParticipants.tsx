import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { CourseOperations } from './CourseOperations';
import { CourseDialog, CourseDialogButton, CourseDialogCancel, CourseDialogRetry } from './CourseDialog';
import { ButtonView } from '../components/ui/button-view';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { MenuListItem, MenuListItemButton } from '../components/ui/menu-list';
import { Users } from '../components/video/CourseIcons';
import { MessageAlert } from '../components/common/MessageAlert';
export function ServerCourseParticipants({ subject, courseId, locale, canManage, t, children }: {
  subject: string; courseId: number; locale: 'ja' | 'en'; canManage: boolean; t: TFunction; children: ReactNode;
}) {
  const cancel = <CourseDialogCancel template={<ButtonView type="button" variant="outline" size="sm">{t('common.actions.cancel')}</ButtonView>} />;
  return <CourseOperations subject={subject} courseId={courseId} locale={locale}><CourseDialog kind="participants" subject={subject} courseId={courseId} locale={locale} canManage={canManage}
    loading={<div className="space-y-3"><InlineLoadingView label={t('common.messages.loading')} />{cancel}</div>}
    failure={<div className="space-y-3"><MessageAlert type="error" message={t('common.messages.pageLoadFailed')} /><div className="flex gap-3">
      <CourseDialogRetry template={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>} />{cancel}</div></div>}>
    {children}
  </CourseDialog></CourseOperations>;
}
export const CourseParticipantsButton = CourseDialogButton;

export function ServerCourseParticipantsMenuItem({ t }: { t: TFunction }) {
  return <MenuListItem><CourseDialogButton kind="participants" template={<MenuListItemButton type="box" size="regular" >
    <Users className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{t('videos.courseMembers.open')}</span>
  </MenuListItemButton>} /></MenuListItem>;
}
