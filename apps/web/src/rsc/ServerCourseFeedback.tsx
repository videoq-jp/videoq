import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { ButtonView } from '../components/ui/button-view';
import { MessageAlert } from '../components/common/MessageAlert';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { CourseFeedback, CourseFeedbackRetry, CourseFeedbackCancel } from './CourseDetailControls';

/** Prepared fallback controls keep translations and presentation outside the initial client graph. */
export function ServerCourseFeedback({ subject, courseId, locale, t, children }: {
  subject: string; courseId: number; locale: 'ja' | 'en'; t: TFunction; children: ReactNode;
}) {
  const cancel = <CourseFeedbackCancel template={<ButtonView type="button" variant="outline" size="sm">{t('common.actions.cancel')}</ButtonView>} />;
  return <CourseFeedback subject={subject} courseId={courseId} locale={locale}
    loading={<div className="space-y-3"><InlineLoadingView label={t('common.messages.loading')} />{cancel}</div>}
    failure={<div className="space-y-3"><MessageAlert type="error" message={t('common.messages.pageLoadFailed')} /><div className="flex gap-3">
      <CourseFeedbackRetry template={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>} />{cancel}</div></div>}>
    {children}
  </CourseFeedback>;
}
