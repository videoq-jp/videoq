import { useTranslation } from 'react-i18next';
import { getStatusLabel } from '@/lib/utils/video';
import { StatusBadgeView } from './StatusBadgeView';

interface StatusBadgeProps {
  status: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export function StatusBadge({ status, size = 'sm', className }: StatusBadgeProps) {
  const { t } = useTranslation();
  return <StatusBadgeView status={status} label={t(getStatusLabel(status))} size={size} className={className} />;
}
