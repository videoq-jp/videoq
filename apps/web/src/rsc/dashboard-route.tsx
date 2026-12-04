import { dashboardLoader } from '../server/dashboard.server';
export { ServerContentErrorBoundary as ServerErrorBoundary } from './RouteError';

export const loader = dashboardLoader;

export function meta({ loaderData }: { loaderData?: { title: string } }) { return [{ title: loaderData?.title ?? 'VideoQ' }]; }
// The loader always redirects; no dashboard is rendered.
export function ServerComponent() { return null; }
