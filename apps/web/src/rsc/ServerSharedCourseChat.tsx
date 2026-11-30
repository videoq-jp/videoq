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
import { sharedCourseFallbacks } from './server-shared-course-fallbacks';
import { SharedCourseChat, SharedCourseChatInput, SharedCourseChatSend } from './SharedCourseControls';

/** The original public greeting and composer are prepared without auth/chat factories. */
export function ServerSharedCourseChat({ t, ...props }: Omit<ComponentProps<typeof SharedCourseChat>, 'initial' | 'failure' | 'retry'> & { t: TFunction }) {
  const initial = <ChatPanelFrameView title={t('chat.title')} currentConversation={t('chat.currentConversation')} historyLabel={t('chat.history')}
    showTitle={false} showTabs={false} headingLevel="h3" className="min-h-0 flex-1 border-0">
    <div className="flex min-h-0 flex-1 flex-col"><div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 [overflow-anchor:none] [scrollbar-gutter:stable]">
      <ChatAssistantBubbleView label={t('chat.answerLabel')}><MessageBodyFrame><p>{t('chat.assistantGreeting')}</p></MessageBodyFrame></ChatAssistantBubbleView><div />
    </div><ChatComposerFieldsView input={<SharedCourseChatInput template={<Input blockSize="lg" className="w-full pr-16" aria-label={t('chat.placeholder')} />} />}
      send={<SharedCourseChatSend template={<ButtonView type="button" variant="solid" size="xs" className="absolute right-2 top-1/2 h-11 min-w-0 w-11 -translate-y-1/2 px-0" aria-label={t('common.actions.send')}><Send className="h-4 w-4" /></ButtonView>} />} /></div>
  </ChatPanelFrameView>;
  return <SharedCourseChat {...props} initial={initial} failure={<MessageAlert type="error" message={t('common.messages.pageLoadFailed')} />}
    retry={sharedCourseFallbacks(t).retry} />;
}
