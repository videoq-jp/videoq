import { type RouteConfig, index, route } from '@react-router/dev/routes'
export default [
  index('dashboard-route.tsx', { id: 'home' }),
  route('en', 'dashboard-en-route.tsx', { id: 'en-home', caseSensitive: true }),
  route('*', 'legacy-route.tsx'),
] satisfies RouteConfig
