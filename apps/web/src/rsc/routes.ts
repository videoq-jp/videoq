import { type RouteConfig, index, layout, route } from '@react-router/dev/routes'
export default [
  route('videos/_page', 'video-library-page-route.tsx', { id: 'video-library-page', caseSensitive: true }),
  route('en/videos/_page', 'video-library-page-en-route.tsx', { id: 'video-library-page-en', caseSensitive: true }),
  layout('application-route.tsx', [
    index('dashboard-route.tsx', { id: 'home' }),
    route('en', 'dashboard-en-route.tsx', { id: 'en-home', caseSensitive: true }),
    route('videos', 'video-library-ja-route.tsx', { id: 'video-library-ja' }),
    route('en/videos', 'video-library-en-route.tsx', { id: 'video-library-en' }),
    route('*', 'legacy-route.tsx'),
])] satisfies RouteConfig
