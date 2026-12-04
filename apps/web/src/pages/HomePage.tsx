import { useAuthSession } from '@/lib/authSession';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { Navigate, useLocation } from 'react-router';
import { isOnprem } from '@/lib/deployment';
import { addLocalePrefix, useLocale } from '@/lib/i18n';
import LandingPage from '@/pages/LandingPage';

export default function HomePage() {
  const session = useAuthSession();
  const locale = useLocale();
  const location = useLocation();
  // Keep the public landing ready while an anonymous cookie session is checked.
  if (!session.data?.user) {
    if (isOnprem) return session.isPending ? <LoadingSpinner fullScreen /> : <Navigate to={addLocalePrefix('/login', locale)} replace />;
    return <LandingPage />;
  }
  return <Navigate to={addLocalePrefix('/videos', locale) + location.search + location.hash} replace />;
}
