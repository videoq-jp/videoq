import {
  NotificationBanner,
  NotificationBannerBody,
  type NotificationBannerType,
} from '@/components/ui/notification-banner';

interface MessageAlertProps {
  message: string;
  type: 'error' | 'success' | 'warning';
  role?: 'alert' | 'status';
  className?: string;
  iconLabel?: string;
}

const typeMap: Record<MessageAlertProps['type'], NotificationBannerType> = {
  error: 'error',
  success: 'success',
  warning: 'warning',
};

// Immutable empty body is shared across Server-prepared alert variants.
const emptyBody = <NotificationBannerBody />;

export function MessageAlert({ message, type, role = 'alert', className, iconLabel }: MessageAlertProps) {
  return (
    <NotificationBanner
      bannerStyle="standard"
      type={typeMap[type]}
      title={message}
      role={role}
      className={className}
      iconLabel={iconLabel}
    >
      {emptyBody}
    </NotificationBanner>
  );
}
