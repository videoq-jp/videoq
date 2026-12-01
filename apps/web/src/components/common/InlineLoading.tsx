import { useTranslation } from 'react-i18next';
import { InlineLoadingView } from './InlineLoadingView';

export function InlineLoading({ message, className }: { message?: string; className?: string }) {
  const { t } = useTranslation();
  return <InlineLoadingView label={message ?? t('common.messages.loading')} className={className} />;
}
