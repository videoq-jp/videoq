import { useEffect } from 'react';
import { trackLandingEvent } from '@/lib/landingAnalytics';
import LoginPage from './LoginPage';

export default function SignupPage() {
  useEffect(() => { trackLandingEvent('signup_view'); }, []);
  return <LoginPage signup />;
}
