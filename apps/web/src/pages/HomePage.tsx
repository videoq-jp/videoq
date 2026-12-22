import { useAuthSession } from '@/lib/authSession';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { Navigate } from 'react-router';
import { isOnprem } from '@/lib/deployment';
import LandingPage from '@/pages/LandingPage';

import { lazy, Suspense, useEffect } from 'react';
import { HomeDashboardPending } from '@/components/home/HomeDashboardLayout';
const HomeDashboard = lazy(() => import('@/pages/HomeDashboard'));

/**
 * The Worker sets this fixed attribute on the shell it serves for "/" when a
 * session cookie is present. It only hints which placeholder to show while the
 * session is verified; it is never an authentication decision.
 */
const SIGNED_IN_HINT = 'signedIn';

function hasSignedInHint(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dataset[SIGNED_IN_HINT] === '1';
}

export default function HomePage() {
  const session = useAuthSession();
  // The hint only covers the initial session check; drop it once that settles
  // so later client-side visits to "/" (e.g. after logout) use the normal path.
  useEffect(() => {
    if (!session.isPending) delete document.documentElement.dataset[SIGNED_IN_HINT];
  }, [session.isPending]);

  // Public content is ready immediately, including while the cookie session is checked.
  if (!session.data?.user) {
    if (isOnprem) return session.isPending ? <LoadingSpinner fullScreen /> : <Navigate to="/login" replace />;
    // A session cookie exists: keep the landing page out of the first paint and
    // show the dashboard skeleton. If the check fails or the cookie is stale,
    // isPending ends and the landing page renders below.
    if (session.isPending && hasSignedInHint()) return <HomeDashboardPending />;
    return <LandingPage />;
  }

  return <Suspense fallback={<HomeDashboardPending username={session.data.user.username ?? undefined} />}><HomeDashboard /></Suspense>;
}
