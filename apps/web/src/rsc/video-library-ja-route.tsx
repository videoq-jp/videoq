import { videoLibraryLoader } from '../server/video-library.server';
import { ServerVideoLibrary } from './ServerVideoLibrary';
export { ServerContentErrorBoundary as ServerErrorBoundary } from './RouteError';
export const loader = videoLibraryLoader;
export function meta({ loaderData }: { loaderData?: { title: string } }) { return [{ title: loaderData?.title ?? 'VideoQ' }]; }
export function ServerComponent() { return <ServerVideoLibrary />; }
