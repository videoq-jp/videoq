import { Plus } from '../components/video/CourseIcons';
import { courseListData } from '../server/course-list.server';
import { requestScope } from '../server/request-scope.server';
import { serverTranslations } from '../server/translations.server';
import { BrowsePageHeader } from '../components/browse/BrowsePageHeader';
import { ButtonView } from '../components/ui/button-view';
import { Heading, HeadingTitle } from '../components/ui/heading';
import { BrowseGrid } from '../components/browse/BrowseCard';
import { UtilityLink } from '../components/ui/utility-link';
import { ErrorMessage } from '../components/auth/ErrorMessage';
import { localizedPath } from '../lib/seo';
import { ApplicationLink } from './ApplicationLink';
import { CourseCreate, CourseCreateButton, CourseFormSlot } from './CourseCreate';
import { CourseResults } from './CourseResults';
import { serverCourseRows } from './ServerCourseRows';

export async function ServerCourseList() {
  const scope = requestScope();
  const [model, t, session] = await Promise.all([courseListData(), serverTranslations(scope.locale), scope.session()]);
  if (!session) throw new Response(null, { status: 401 });
  const create = (className?: string, secondary = false) => <CourseCreateButton><ButtonView type="button" variant={secondary ? "outline" : "solid"} size="md" className={className}><Plus className="w-4 h-4 mr-2" />{t('videos.courses.create')}</ButtonView></CourseCreateButton>;
  const rows = serverCourseRows(model.courses, scope.locale, t);
  return <CourseCreate slotted locale={scope.locale} loadingLabel={t('common.messages.loading')} failureLabel={t('common.messages.connectionFailed')} retryLabel={t('settings.retry')}>
    <BrowsePageHeader title={t('videos.courses.title')} description={t('videos.courses.subtitle')} action={create('shrink-0')} />
    <CourseFormSlot />
    <div className="w-full">
      <CourseResults subject={session.user.id} snapshot={scope.requestId} action={localizedPath('/videos/courses/_page', scope.locale)} locale={scope.locale}
        first={rows} hasNext={model.hasNext} unavailable={model.unavailable} list={<BrowseGrid />}
        joinedHeading={<Heading size="20" className="mb-3"><HeadingTitle level="h2">{t('videos.courses.joinedTitle')}</HeadingTitle></Heading>}
        failure={<ErrorMessage iconLabel={t('common.notificationTypes.error')} message={t('common.messages.connectionFailed')} />}
        retry={<ButtonView type="button" variant="outline" size="sm" className="mt-3">{t('videos.courses.retryLoad')}</ButtonView>}
        loadingLabel={t('videos.courses.loadingMore')} resultsLabel={t('videos.courses.title')}
        empty={model.courses.length === 0 && !model.unavailable ? <div className="flex flex-col items-start justify-center border-t border-solid-gray-420 py-12">
          <Heading size="20" hasChip className="mb-2"><HeadingTitle level="h2">{t('videos.courses.empty')}</HeadingTitle></Heading>
          <p className="max-w-2xl text-std-17N-170 text-solid-gray-700">{t('videos.courses.emptyDescription')}</p>
          <div className="mt-6 flex flex-wrap items-center gap-4">{create(undefined, true)}<UtilityLink asChild><ApplicationLink to={localizedPath('/videos', scope.locale)}>{t('videos.goToLibrary')}</ApplicationLink></UtilityLink></div>
        </div> : null}
      />
    </div>
  </CourseCreate>;
}
