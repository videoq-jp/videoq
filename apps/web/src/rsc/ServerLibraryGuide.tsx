import { STEP_ORDER, type StepKey } from '../application/getting-started';
import { requestScope } from '../server/request-scope.server';
import { libraryGuideData } from '../server/library-guide.server';
import { serverTranslations } from '../server/translations.server';
import { localizedPath } from '../lib/seo';
import { GettingStartedGuideView } from '../components/home/GettingStartedGuideView';
import { BrowseDisclosure } from '../components/browse/BrowseDisclosure';
import { ButtonView } from '../components/ui/button-view';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { MessageAlert } from '../components/common/MessageAlert';
import { DashboardGuide, DashboardGuideDismiss } from './DashboardGuide';
import { ServerButtonLink } from './ServerButtonLink';

/** Rendered in its own Suspense boundary so optional guidance never delays the cards. */
export async function ServerLibraryGuide({ userId }: { userId: string }) {
  const scope = requestScope();
  const t = await serverTranslations(scope.locale);
  let model;
  try { model = await libraryGuideData(); }
  catch (error) {
    if (!(error instanceof Response) || error.status !== 503) throw error;
    return <div className="mb-6"><BrowseDisclosure title={t('home.gettingStarted.title')}>
      <MessageAlert type="error" iconLabel={t('common.notificationTypes.error')} message={t('common.messages.connectionFailed')} />
      <ServerButtonLink className="mt-4" variant="outline" reloadDocument to={localizedPath('/videos', scope.locale) + new URL(scope.request.url).search}>{t('settings.retry')}</ServerButtonLink>
    </BrowseDisclosure></div>;
  }
  const { guide, ownedCourse } = model;
  const current = guide.currentKey;
  if (!current) return null;
  const href = (path: string) => localizedPath(path, scope.locale);
  const course = href(ownedCourse ? `/videos/courses/${ownedCourse.id}` : '/videos/courses');
  const action = <ServerButtonLink variant={current === 'transcribe' ? 'outline' : 'solid'} to={current === 'upload' ? href('/videos') + '?upload=true' : current === 'transcribe' ? href('/videos') : course}>
    {t(current === 'course' && ownedCourse ? 'home.gettingStarted.steps.course.addVideosAction' : `home.gettingStarted.steps.${current}.action`)}
  </ServerButtonLink>;
  return <DashboardGuide focusReturnSelector='[data-library-action="upload"]' userId={userId} dismissLabel={t('home.gettingStarted.dismiss')}><div className="mb-6"><BrowseDisclosure title={t('home.gettingStarted.title')}>
    <GettingStartedGuideView title={t('home.gettingStarted.title')}
      dismissControl={<DashboardGuideDismiss><ButtonView type="button" variant="text" size="sm">{t('home.gettingStarted.dismiss')}</ButtonView></DashboardGuideDismiss>}
      stepLabel={t('home.gettingStarted.stepLabel')} completedLabel={t('home.gettingStarted.completed')}
      steps={Object.fromEntries(STEP_ORDER.map(key => [key, { title: t(`home.gettingStarted.steps.${key}.title`), description: t(`home.gettingStarted.steps.${key}.description`) }])) as Record<StepKey, { title: string; description: string }>}
      currentKey={current} done={guide.done} isWaiting={guide.isWaiting} waitingContent={<InlineLoadingView label={t('home.gettingStarted.processing')} />} action={action} />
  </BrowseDisclosure></div></DashboardGuide>;
}
