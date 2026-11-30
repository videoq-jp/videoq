import { ArrowLeft } from '../components/video/CourseIcons';
import type { TFunction } from 'i18next';
import { courseDetailData } from '../server/course-detail.server';
import { courseVideoPresentation } from '../server/course-video-presentation.server';
import { requestScope } from '../server/request-scope.server';
import { serverTranslations } from '../server/translations.server';
import { localizedPath } from '../lib/seo';
import { UtilityLink } from '../components/ui/utility-link';
import { ErrorMessageView } from '../components/auth/ErrorMessageView';
import { ApplicationLink } from './ApplicationLink';
import { ServerCourseDetailView } from './ServerCourseDetailView';
import '../index.css';

export function CourseDetailFailure({ locale, message, t }: { locale: 'ja' | 'en'; message: string; t: TFunction }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center gap-4"><ErrorMessageView heading={message} />
    <UtilityLink asChild><ApplicationLink to={localizedPath('/videos/courses', locale)} className="inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" />{t('common.actions.backToList')}</ApplicationLink></UtilityLink>
  </div>;
}
export async function ServerCourseDetail() {
  const scope = requestScope();
  const [model, t] = await Promise.all([courseDetailData(), serverTranslations(scope.locale)]);
  if (!model.course) return <CourseDetailFailure locale={scope.locale} message={t('common.messages.connectionFailed')} t={t} />;
  const initial = courseVideoPresentation(model.initialVideo, model.course.description ?? '', t);
  return <ServerCourseDetailView subject={model.subject} course={model.course} locale={scope.locale} canManage={model.canManage}
    initial={initial} snapshot={scope.requestId} action={localizedPath(`/videos/courses/${model.id}/_selection`, scope.locale)} t={t} />;
}
