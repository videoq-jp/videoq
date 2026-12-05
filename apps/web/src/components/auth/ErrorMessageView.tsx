import type { ReactNode } from 'react';
import { NotificationBanner, NotificationBannerBody } from '@/components/ui/notification-banner';
/** Original error presentation with a heading slot for prepared Server markup. */
export function ErrorMessageView({ heading, body = null, iconLabel }: { heading: ReactNode; body?: ReactNode; iconLabel?: string }) {
  return <NotificationBanner bannerStyle="standard" type="error" title={heading} role="alert" iconLabel={iconLabel}><NotificationBannerBody>{body}</NotificationBannerBody></NotificationBanner>;
}
