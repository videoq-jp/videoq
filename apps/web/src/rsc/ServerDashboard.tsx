// Static icon geometry from lucide-react (ISC); appearance matches the existing controls.
import { features } from '../lib/deployment';
import { localizedPath } from '../lib/seo';
import { getStatusLabel } from '../lib/utils/video';
import { cn } from '../lib/digital-agency/cn';
import { STEP_ORDER, type StepKey } from '../application/getting-started';
import { requestScope } from '../server/request-scope.server';
import { dashboardData } from '../server/dashboard.server';
import { serverTranslations } from '../server/translations.server';
import { AppPageHeader } from '../components/layout/AppPageHeader';
import { DashboardActions, DashboardRecentVideos, DashboardStats, DashboardUsage } from '../components/home/DashboardSections';
import { GettingStartedGuideView } from '../components/home/GettingStartedGuideView';
import { InlineLoadingView } from '../components/common/InlineLoadingView';
import { MessageAlert } from '../components/common/MessageAlert';
import { menuListItemVariants } from '../components/ui/menu-list';
import { ButtonView } from '../components/ui/button-view';
import { UtilityLink } from '../components/ui/utility-link';
import { ApplicationLink, HomeLocalePreference } from './ApplicationLink';
import { DashboardGuide, DashboardGuideDismiss } from './DashboardGuide';
import { ServerButtonLink } from './ServerButtonLink';
import { LocalizedTime } from './LocalizedTime';
import { ServerAppShell } from './ServerAppShell';
import '../index.css';

const gb = (value: number | null | undefined) => ((value ?? 0) / 1024 ** 3).toFixed((value ?? 0) >= 10 * 1024 ** 3 ? 0 : 1);

export async function ServerDashboard() {
  const { locale } = requestScope();
  const [model, t] = await Promise.all([dashboardData(), serverTranslations(locale)]);
  const { account, statistics, processing, guide, ownedCourse } = model;
  const href = (path: string) => localizedPath(path, locale);
  const upload = href('/videos') + '?upload=true';
  const course = href(ownedCourse ? `/videos/courses/${ownedCourse.id}` : '/videos/courses');
  const summary = [{ label: t('home.stats.totalVideos'), value: statistics.total }, { label: t('home.stats.analysisCompleted'), value: statistics.completed },
    { label: t('home.stats.processing'), value: processing }, { label: t('home.stats.courses'), value: model.courseCount }];
  const usage = [
    { label: t('quota.usage.storage'), value: gb(account.used_storage_bytes), limit: account.storage_limit_bytes == null ? null : gb(account.storage_limit_bytes), unit: t('quota.usage.gb') },
    { label: t('quota.usage.monthlyUpload'), value: gb(account.used_upload_bytes), limit: account.monthly_upload_limit_bytes == null ? null : gb(account.monthly_upload_limit_bytes), unit: t('quota.usage.gb') },
    { label: t('quota.usage.transcription'), value: Math.ceil((account.used_processing_seconds ?? 0) / 60), limit: account.processing_limit_seconds == null ? null : Math.ceil(account.processing_limit_seconds / 60), unit: t('quota.usage.min') },
    { label: t('quota.usage.aiAnswers'), value: account.used_ai_answers ?? 0, limit: account.ai_answers_limit ?? null },
  ];
  const actions = [
    { href: upload, title: t('home.actions.upload.title') },
    { href: href('/videos'), title: t('home.actions.library.title'), description: t('home.actions.library.descriptionLong', { count: statistics.total }) },
    { href: href('/videos/courses'), title: t('home.actions.courses.title'), description: t('home.actions.courses.descriptionLong', { count: model.courseCount }) },
  ];
  const current = guide.currentKey;
  const guideAction = current && <ServerButtonLink variant={current === 'transcribe' ? 'outline' : 'solid'} to={current === 'upload' ? upload : current === 'transcribe' ? href('/videos') : course}>
    {t(current === 'course' && ownedCourse ? 'home.gettingStarted.steps.course.addVideosAction' : `home.gettingStarted.steps.${current}.action`)}
  </ServerButtonLink>;
  return <ServerAppShell locale={locale} t={t} admin={Boolean(account.is_admin)} path="/">
    <HomeLocalePreference locale={locale} />
    <AppPageHeader badge={t('home.welcome.badge')} title={t('home.welcome.greeting', { username: account.username })} description={t('home.welcome.dailyMotivation')}
      action={<ServerButtonLink to={upload} className="shrink-0"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-upload mr-2 h-4 w-4" aria-hidden="true"><path d="M12 3v12" /><path d="m17 8-5-5-5 5" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /></svg>{t('home.actions.upload.title')}</ServerButtonLink>}
    />
    {current && <DashboardGuide userId={account.id} dismissLabel={t('home.gettingStarted.dismiss')}>
      <GettingStartedGuideView title={t('home.gettingStarted.title')} dismissControl={<DashboardGuideDismiss><ButtonView type="button" variant="text" size="sm">{t('home.gettingStarted.dismiss')}</ButtonView></DashboardGuideDismiss>}
        stepLabel={t('home.gettingStarted.stepLabel')} completedLabel={t('home.gettingStarted.completed')}
        steps={Object.fromEntries(STEP_ORDER.map(key => [key, { title: t(`home.gettingStarted.steps.${key}.title`), description: t(`home.gettingStarted.steps.${key}.description`) }])) as Record<StepKey, { title: string; description: string }>}
        currentKey={current} done={guide.done} isWaiting={guide.isWaiting} waitingContent={<InlineLoadingView label={t('home.gettingStarted.processing')} />} action={guideAction}
      />
    </DashboardGuide>}
    {statistics.total > 0 && <DashboardStats title={t('home.stats.summaryTitle')} items={summary} />}
    <DashboardActions title={t('home.actions.sectionTitle')} items={actions} renderAction={(index, children) => <ApplicationLink to={actions[index].href} data-type="box" data-size="regular" className={cn(menuListItemVariants(), 'w-full flex-col items-start gap-1 py-4 no-underline')}>{children}</ApplicationLink>} />
    <DashboardUsage title={t('home.usage.title')} description={t('home.usage.description')} items={usage} unlimitedLabel={t('quota.usage.unlimited')}
      notice={account.is_over_quota ? <MessageAlert type="error" message={t('quota.errors.overQuota')} /> : undefined}
      upgrade={features.billing && (account.plan_code ?? 'free') === 'free' ? <ServerButtonLink to={href('/pricing')} variant="outline" reloadDocument>{t('home.usage.upgrade')}</ServerButtonLink> : undefined}
    />
    {model.videos.length > 0 && <DashboardRecentVideos title={t('home.recentVideos.title')} viewAll={<UtilityLink asChild><ApplicationLink to={href('/videos')}>{t('home.recentVideos.viewAll')}</ApplicationLink></UtilityLink>}
      videos={model.videos.map(video => ({ id: video.id, title: video.title, detail: <>{t(getStatusLabel(video.status))}<span className="mx-2 text-solid-gray-300">|</span><LocalizedTime iso={video.uploaded_at} locale={locale} format="video" /></> }))}
      renderLink={(id, children) => <ApplicationLink to={href(`/videos/${id}`)} className={cn(menuListItemVariants(), 'w-full justify-between gap-4 py-4 no-underline')} data-type="box" data-size="regular">{children}</ApplicationLink>}
    />}
  </ServerAppShell>;
}
