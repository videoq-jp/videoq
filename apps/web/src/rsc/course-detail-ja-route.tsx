import { isRouteErrorResponse } from 'react-router';
import { courseDetailLoader } from '../server/course-detail.server';
import { requestScope } from '../server/request-scope.server';
import { serverTranslations } from '../server/translations.server';
import { ServerCourseDetail, CourseDetailFailure } from './ServerCourseDetail';
export const loader = courseDetailLoader;
export function meta({ loaderData }: { loaderData?: { title: string } }) { return [{ title: loaderData?.title ?? 'VideoQ' }]; }
export function ServerComponent() { return <ServerCourseDetail />; }
export async function ServerErrorBoundary({ error }: { error: unknown }) {
  const { locale } = requestScope(), t = await serverTranslations(locale);
  const status = isRouteErrorResponse(error) ? error.status : 503;
  return <CourseDetailFailure locale={locale} t={t} message={status === 403 ? (locale === 'en' ? 'Access denied' : 'アクセスできません') : t(status === 404 || status === 410 ? 'common.messages.courseNotFound' : 'common.messages.connectionFailed')} />;
}
