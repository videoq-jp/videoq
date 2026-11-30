import { type RouteConfig, index, layout, route } from '@react-router/dev/routes'
export default [
  route('videos/_page', 'video-library-page-route.tsx', { id: 'video-library-page', caseSensitive: true }),
  route('en/videos/_page', 'video-library-page-en-route.tsx', { id: 'video-library-page-en', caseSensitive: true }),
  route('videos/courses/_page', 'course-page-route.tsx', { id: 'course-page-ja', caseSensitive: true }),
  route('en/videos/courses/_page', 'course-page-en-route.tsx', { id: 'course-page-en', caseSensitive: true }),
  route('videos/courses/:id/_selection', 'course-selection-route.tsx', { id: 'course-selection-ja', caseSensitive: true }),
  route('en/videos/courses/:id/_selection', 'course-selection-en-route.tsx', { id: 'course-selection-en', caseSensitive: true }),
  route('share/:slug/_selection', 'shared-course-selection-route.tsx', { id: 'shared-course-selection-ja', caseSensitive: true }),
  route('en/share/:slug/_selection', 'shared-course-selection-en-route.tsx', { id: 'shared-course-selection-en', caseSensitive: true }),
  route('share/:slug/_access', 'shared-course-access-route.tsx', { id: 'shared-course-access-ja', caseSensitive: true }),
  route('en/share/:slug/_access', 'shared-course-access-en-route.tsx', { id: 'shared-course-access-en', caseSensitive: true }),
  layout('application-route.tsx', [
    index('dashboard-route.tsx', { id: 'home' }),
    route('en', 'dashboard-en-route.tsx', { id: 'en-home', caseSensitive: true }),
    route('videos', 'video-library-ja-route.tsx', { id: 'video-library-ja' }),
    route('en/videos', 'video-library-en-route.tsx', { id: 'video-library-en' }),
    route('videos/courses', 'course-list-ja-route.tsx', { id: 'course-list-ja' }),
    route('en/videos/courses', 'course-list-en-route.tsx', { id: 'course-list-en', caseSensitive: true }),
    route('videos/courses/:id', 'course-detail-ja-route.tsx', { id: 'course-detail-ja' }),
    route('en/videos/courses/:id', 'course-detail-en-route.tsx', { id: 'course-detail-en', caseSensitive: true }),
    route('*', 'legacy-route.tsx'),
])] satisfies RouteConfig
