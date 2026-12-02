import { useTranslation } from 'react-i18next';
import { ChatComposerView, type ChatComposerViewProps } from './ChatComposerView';

export type ChatComposerProps = Omit<ChatComposerViewProps, 'placeholder' | 'sendLabel'>;

/** Existing composer behavior with presentation also available to Server Components. */
export function ChatComposer(props: ChatComposerProps) {
  const { t } = useTranslation();
  return <ChatComposerView {...props} placeholder={t('chat.placeholder')} sendLabel={t('common.actions.send')} />;
}
