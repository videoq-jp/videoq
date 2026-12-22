import { useTranslation } from 'react-i18next';
import { ChatComposerView, type ChatComposerViewProps } from './ChatComposerView';

export type ChatComposerProps = Omit<ChatComposerViewProps, 'placeholder' | 'sendLabel'>;

/** Translated labels for the shared chat composer presentation. */
export function ChatComposer(props: ChatComposerProps) {
  const { t } = useTranslation();
  return <ChatComposerView {...props} placeholder={t('chat.placeholder')} sendLabel={t('common.actions.send')} />;
}
