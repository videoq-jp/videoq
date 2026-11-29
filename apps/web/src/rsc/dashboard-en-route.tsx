import { dashboardLoader } from '../server/dashboard.server';
import { ServerDashboard } from './ServerDashboard';
export { ServerContentErrorBoundary as ServerErrorBoundary } from './RouteError';

// Separate locale entry keeps its client metadata independently measurable.
export const loader = dashboardLoader;
export function meta({ loaderData }: { loaderData?: { title: string } }) { return [{ title: loaderData?.title ?? 'VideoQ' }]; }
export function ServerComponent() { return <ServerDashboard />; }
