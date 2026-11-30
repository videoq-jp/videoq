import { type RouteConfig, index, route } from '@react-router/dev/routes'
export default [index('legacy-route.tsx', { id: 'home' }), route('*', 'legacy-route.tsx')] satisfies RouteConfig
