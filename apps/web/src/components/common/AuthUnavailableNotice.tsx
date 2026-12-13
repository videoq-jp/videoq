import { useTranslation } from 'react-i18next';
import { MessageAlert } from '@/components/common/MessageAlert';
import { Button } from '@/components/ui/button';

/** Shown when the session exists but the account profile could not be read. */
export function AuthUnavailableNotice({ onRetry, className }: { onRetry: () => void; className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={['space-y-3', className].filter(Boolean).join(' ')}>
      <MessageAlert type="error" message={t('auth.unavailable.message')} />
      <Button type="button" variant="outline" onClick={onRetry}>{t('auth.unavailable.retry')}</Button>
    </div>
  );
}
