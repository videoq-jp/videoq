import { features } from '../lib/deployment';
import { localizedPath } from '../lib/seo';
import { getStatusLabel } from '../lib/utils/video';
import { APP_CONTAINER_CLASS } from '../components/layout/layoutTokens';
import { STEP_ORDER } from '../application/getting-started';
import { requestScope } from '../server/request-scope.server';
import { dashboardData } from '../server/dashboard.server';
import { serverTranslations } from '../server/translations.server';
import { ApplicationLink, HomeLocalePreference, LanguageLink } from './ApplicationLink';
import { DashboardGuide } from './DashboardGuide';
import { LogoutButton, SessionBoundary } from './SessionBoundary';
import { LocalizedTime } from './LocalizedTime';
import '../index.css';

const heading = 'mb-4 text-std-24B-150 md:text-std-32B-150';
const section = 'mb-16 md:mb-24';
const row = 'flex flex-wrap items-baseline justify-between gap-4 border-b border-solid-gray-200 py-4';
const action = 'inline-block rounded-8 bg-blue-900 px-6 py-3 text-white no-underline focus-visible:outline-4 focus-visible:outline-black focus-visible:outline-offset-4';
const gb = (value: number | null | undefined) => ((value ?? 0) / 1024 ** 3).toFixed((value ?? 0) >= 10 * 1024 ** 3 ? 0 : 1);

export async function ServerDashboard() {
  const { locale } = requestScope();
  const [model, t] = await Promise.all([dashboardData(), serverTranslations(locale)]);
  const { account, session, statistics, processing, guide, ownedCourse } = model;
  const href = (path: string) => localizedPath(path, locale);
  const login = href('/login');
  const upload = href('/videos') + '?upload=true';
  const course = href(ownedCourse ? `/videos/courses/${ownedCourse.id}` : '/videos/courses');
  const nav = [['/', 'home'], ['/videos', 'videoLibrary'], ['/videos/courses', 'coursesNav'], ['/settings', 'settings'],
    ...(account.is_admin ? [['/admin', 'admin']] : [])];
  const summary = [[t('home.stats.totalVideos'), statistics.total], [t('home.stats.analysisCompleted'), statistics.completed],
    [t('home.stats.processing'), processing], [t('home.stats.courses'), model.courseCount]];
  const usage = [
    { label: t('quota.usage.storage'), value: gb(account.used_storage_bytes), limit: account.storage_limit_bytes == null ? null : gb(account.storage_limit_bytes), unit: t('quota.usage.gb') },
    { label: t('quota.usage.monthlyUpload'), value: gb(account.used_upload_bytes), limit: account.monthly_upload_limit_bytes == null ? null : gb(account.monthly_upload_limit_bytes), unit: t('quota.usage.gb') },
    { label: t('quota.usage.transcription'), value: Math.ceil((account.used_processing_seconds ?? 0) / 60), limit: account.processing_limit_seconds == null ? null : Math.ceil(account.processing_limit_seconds / 60), unit: t('quota.usage.min') },
    { label: t('quota.usage.aiAnswers'), value: account.used_ai_answers ?? 0, limit: account.ai_answers_limit, unit: '' },
  ];
  const actions = [
    { href: upload, title: t('home.actions.upload.title'), description: '' },
    { href: href('/videos'), title: t('home.actions.library.title'), description: t('home.actions.library.descriptionLong', { count: statistics.total }) },
    { href: href('/videos/courses'), title: t('home.actions.courses.title'), description: t('home.actions.courses.descriptionLong', { count: model.courseCount }) },
  ];
  return <SessionBoundary key={`${session.user.id}:${session.session.expiresAt}`} subject={session.user.id} expiresAt={session.session.expiresAt}
    login={login} checkingLabel={t('common.messages.loading')} failureLabel={t('common.messages.connectionFailed')} retryLabel={t('settings.retry')}>
    <HomeLocalePreference locale={locale} />
    <div className="flex min-h-screen flex-col bg-background text-solid-gray-800">
      <header className="border-b border-solid-gray-200 bg-white">
        <nav aria-label={t('navigation.menu')} className={`mx-auto flex flex-wrap items-center gap-6 py-5 ${APP_CONTAINER_CLASS}`}>
          <ApplicationLink to={href('/')} className="mr-auto text-std-24B-150">VideoQ</ApplicationLink>
          {nav.map(([path, label]) => <ApplicationLink key={path} to={href(path)} aria-current={path === '/' ? 'page' : undefined}>{t(`navigation.${label}`)}</ApplicationLink>)}
          <LanguageLink to={localizedPath('/', locale === 'ja' ? 'en' : 'ja')} locale={locale === 'ja' ? 'en' : 'ja'} lang={locale === 'ja' ? 'en' : 'ja'}>{locale === 'ja' ? 'English' : '日本語'}</LanguageLink>
          <LogoutButton login={login} label={t('navigation.logout')} failureLabel={t('navigation.logoutFailed')} />
        </nav>
      </header>
      <main className={`mx-auto w-full flex-1 pb-36 pt-12 lg:pt-20 ${APP_CONTAINER_CLASS}`}>
        <div className="mb-12 flex flex-col items-start justify-between gap-6 sm:flex-row">
          <div className="min-w-0 flex-1"><p>{t('home.welcome.badge')}</p><h1 className="mb-4 break-words text-std-32B-150">{t('home.welcome.greeting', { username: account.username })}</h1><p>{t('home.welcome.dailyMotivation')}</p></div>
          <ApplicationLink to={upload} className={action}>{t('home.actions.upload.title')}</ApplicationLink>
        </div>
        {guide.currentKey && <DashboardGuide userId={account.id} dismissLabel={t('home.gettingStarted.dismiss')}>
          <h2 id="getting-started-title" className={heading}>{t('home.gettingStarted.title')}</h2>
          <ol className="space-y-6 border-l-2 border-solid-gray-420 pl-6">
            {STEP_ORDER.map((key, index) => <li key={key} aria-current={guide.currentKey === key ? 'step' : undefined}>
              <h3 className="text-std-17B-170"><span className="mr-2">{t('home.gettingStarted.stepLabel')} {index + 1}</span>{t(`home.gettingStarted.steps.${key}.title`)}{guide.done[key] && <span className="ml-2">{t('home.gettingStarted.completed')}</span>}</h3>
              {guide.currentKey === key && <><p className="mb-4">{t(`home.gettingStarted.steps.${key}.description`)}</p>
                {guide.isWaiting ? <p role="status">{t('home.gettingStarted.processing')}</p> : <ApplicationLink className={action}
                  to={key === 'upload' ? upload : key === 'transcribe' ? href('/videos') : course}>
                  {t(key === 'course' && ownedCourse ? 'home.gettingStarted.steps.course.addVideosAction' : `home.gettingStarted.steps.${key}.action`)}
                </ApplicationLink>}</>}
            </li>)}
          </ol>
        </DashboardGuide>}
        {statistics.total > 0 && <section className={section}><h2 className={heading}>{t('home.stats.summaryTitle')}</h2>
          <dl className="grid grid-cols-1 border-t border-solid-gray-420 sm:grid-cols-2 lg:grid-cols-4">{summary.map(([label, value]) => <div key={label} className={`${row} sm:pr-6`}><dt>{label}</dt><dd className="text-std-20B-150">{value}</dd></div>)}</dl>
        </section>}
        <section className={section}><h2 className={heading}>{t('home.actions.sectionTitle')}</h2><ul className="border-t border-solid-gray-420">
          {actions.map(item => <li key={item.href} className="border-b border-solid-gray-200"><ApplicationLink to={item.href} className="block py-4"><span className="block text-std-17B-170">{item.title}</span>{item.description && <span className="block">{item.description}</span>}</ApplicationLink></li>)}
        </ul></section>
        <section className={section}><h2 className={heading}>{t('home.usage.title')}</h2><p className="mb-4">{t('home.usage.description')}</p>
          <dl className="border-t border-solid-gray-420">{usage.map(item => <div key={item.label} className={row}><dt>{item.label}</dt><dd>{item.value} {item.unit} / {item.limit ?? t('quota.usage.unlimited')} {item.limit == null ? '' : item.unit}</dd></div>)}</dl>
          {account.is_over_quota && <p role="alert" className="mt-4">{t('quota.errors.overQuota')}</p>}
          {features.billing && (account.plan_code ?? 'free') === 'free' && <a href={href('/pricing')} className="mt-4 inline-block underline">{t('home.usage.upgrade')}</a>}
        </section>
        {model.videos.length > 0 && <section><div className="mb-4 flex justify-between gap-4"><h2 className={heading}>{t('home.recentVideos.title')}</h2><ApplicationLink to={href('/videos')}>{t('home.recentVideos.viewAll')}</ApplicationLink></div>
          <ul className="border-t border-solid-gray-420">{model.videos.map(video => <li key={video.id} className="border-b border-solid-gray-200"><ApplicationLink to={href(`/videos/${video.id}`)} className="block py-4"><span className="block text-std-17B-170">{video.title}</span><span>{t(getStatusLabel(video.status))} | <LocalizedTime iso={video.uploaded_at} locale={locale} /></span></ApplicationLink></li>)}</ul>
        </section>}
      </main>
      <footer className={`mx-auto w-full py-8 ${APP_CONTAINER_CLASS}`}><p>VideoQ</p><p>{t('layout.authBranding.tagline')}</p><p>{t('layout.authFooter', { year: new Date().getFullYear() })}</p></footer>
    </div>
  </SessionBoundary>;
}
