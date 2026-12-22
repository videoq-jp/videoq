import { isOnprem } from "./deployment";
export const PASSWORD_MIN_LENGTH = 12;

const PUBLIC_AUTH_PATHS = [
  '/login',
  '/signup',
  '/change-email',
  '/consent',
  '/moodle/connect',
  '/teaching/connect',
  '/moodle/manage',
  '/share',
  // Public courses (#2178): anyone may view and ask without signing in.
  '/c',
  '/course-invitations',
  '/try',
  '/pricing',
  '/terms',
  '/privacy',
  '/refund',
  '/legal',
  '/guides',
] as const;

export function isPublicAuthPath(pathname: string): boolean {
  if (isOnprem) return ['/login', '/reset-password', '/consent', '/moodle/connect', '/teaching/connect', '/moodle/manage', '/share', '/course-invitations'].some(path => pathname === path || pathname.startsWith(`${path}/`));
  if (pathname === '/') return true;
  return PUBLIC_AUTH_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
