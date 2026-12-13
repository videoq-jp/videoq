import type { ReactNode } from 'react';
import { NotificationBanner, NotificationBannerBody } from '@/components/ui/notification-banner';
/** Original error presentation with a heading slot for prepared Server markup. */
export function ErrorMessageView({ heading, body = null }: { heading: ReactNode; body?: ReactNode }) {
  return <NotificationBanner bannerStyle="standard" type="error" title={heading} role="alert"><NotificationBannerBody>{body}</NotificationBannerBody></NotificationBanner>;
}
