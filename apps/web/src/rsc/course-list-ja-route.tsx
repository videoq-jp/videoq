import { courseListLoader } from '../server/course-list.server';
import { ServerCourseList } from './ServerCourseList';
export { ServerContentErrorBoundary as ServerErrorBoundary } from './RouteError';
export const loader = courseListLoader;
export function meta({ loaderData }: { loaderData?: { title: string } }) { return [{ title: loaderData?.title ?? 'VideoQ' }]; }
export function ServerComponent() { return <ServerCourseList />; }
