import { sharedCourseData, sharedCourseLoader } from '../server/shared-course.server';
import { sharedCourseVideoPresentation } from '../server/course-video-presentation.server';
import { requestScope } from '../server/request-scope.server';
import { serverTranslations } from '../server/translations.server';
import { ServerSharedCourseView } from './ServerSharedCourseView';
import { SharedCourseHomeButton } from './SharedCourseControls';
import { ButtonView } from '../components/ui/button-view';
import { localizedPath } from '../lib/seo';
export const loader = sharedCourseLoader;
export function meta({ loaderData }: { loaderData?: { title: string } }) { return [{ title: loaderData?.title ?? 'VideoQ' }]; }
export async function ServerComponent() {
  const scope = requestScope(), [model, t] = await Promise.all([sharedCourseData(), serverTranslations(scope.locale)]);
  return <ServerSharedCourseView slug={model.slug} course={model.course} locale={scope.locale} snapshot={scope.requestId} t={t}
    initial={sharedCourseVideoPresentation(model.initialVideo, model.course.description ?? '', t, model.slug)} />;
}
export async function ServerErrorBoundary() {
  const { locale } = requestScope(), t = await serverTranslations(locale);
  return <div className="min-h-screen flex flex-col items-center justify-center bg-solid-gray-50 gap-4">
    <p className="text-error-1">{t('common.messages.shareLoadFailed')}</p>
    <SharedCourseHomeButton to={localizedPath('/', locale)} template={<ButtonView variant="solid" size="md">{t('common.actions.backToHome')}</ButtonView>} />
  </div>;
}
