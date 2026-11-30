import type { ComponentProps } from 'react';
import type { TFunction } from 'i18next';
import { Send } from '../components/video/CourseIcons';
import { ChatPanelFrameView } from '../components/chat/ChatPanelFrameView';
import { ChatAssistantBubbleView } from '../components/chat/ChatAssistantBubbleView';
import { MessageBodyFrame } from '../components/chat/MessageBodyFrame';
import { ChatComposerFieldsView } from '../components/chat/ChatComposerView';
import { Input } from '../components/ui/input';
import { ButtonView } from '../components/ui/button-view';
import { MessageAlert } from '../components/common/MessageAlert';
import { CourseChat, CourseChatInput, CourseChatSend, CourseChatTab, CourseChatRetry } from './CourseDetailControls';

/** Same initial greeting/composer as ChatPanel; no chat/Markdown/query factories enter its Client boundary. */
export function ServerCourseChat({ t, ...props }: Omit<ComponentProps<typeof CourseChat>, 'initial' | 'failure' | 'loading'> & { t: TFunction }) {
  const tabClass = 'app-focus min-h-11 rounded-4 px-2 text-oln-16N-100 hover:underline disabled:text-solid-gray-300 disabled:no-underline';
  const initial = <ChatPanelFrameView title={t('chat.title')} currentConversation={t('chat.currentConversation')} historyLabel={t('chat.history')}
    showTitle={false} showTabs={props.canManage} className="min-h-0 flex-1 border-0" tabControls={<>
      <CourseChatTab tab="chat" template={<button type="button" aria-pressed className={`${tabClass} font-bold text-key-900 underline underline-offset-4`}>{t('chat.currentConversation')}</button>} />
      <CourseChatTab tab="history" template={<button type="button" aria-pressed={false} className={`${tabClass} text-solid-gray-600`}>{t('chat.history')}</button>} />
    </>}>
    <div className="flex min-h-0 flex-1 flex-col"><div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 [overflow-anchor:none] [scrollbar-gutter:stable]">
      <ChatAssistantBubbleView label={t('chat.answerLabel')}><MessageBodyFrame><p>{t('chat.assistantGreeting')}</p></MessageBodyFrame></ChatAssistantBubbleView><div />
    </div><ChatComposerFieldsView input={<CourseChatInput template={<Input blockSize="lg" className="w-full pr-16" aria-label={t('chat.placeholder')} />} />}
      send={<CourseChatSend template={<ButtonView type="button" variant="solid" size="xs" className="absolute right-2 top-1/2 h-11 min-w-0 w-11 -translate-y-1/2 px-0" aria-label={t('common.actions.send')}><Send className="h-4 w-4" /></ButtonView>} />} /></div>
  </ChatPanelFrameView>;
  return <CourseChat {...props} initial={initial} loading={initial} failure={<div className="space-y-3"><MessageAlert type="error" message={t('common.messages.pageLoadFailed')} />
    <CourseChatRetry template={<ButtonView type="button" variant="outline" size="sm">{t('chat.retry')}</ButtonView>} /></div>} />;
}
