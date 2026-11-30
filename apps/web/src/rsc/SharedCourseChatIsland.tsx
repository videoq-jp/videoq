'use client';
import { ChatPanel, type ChatPanelProps } from '../components/chat/ChatPanel';
import { SharedInteractionIsland, type SharedIslandProps } from './SharedInteractionIsland';
export type SharedCourseChatIslandProps = SharedIslandProps & Pick<ChatPanelProps,
  'initialInput' | 'initialSend' | 'onInitialSendAccepted' | 'onComposerMount' | 'suggestedQuestions' | 'sendSuggestedQuestions'> & {
  onVideoPlay: (id: number, time: string) => void; onComposerFocus: () => void;
};
/** Uses the original public composer; capability verification never downloads course records. */
export default function SharedCourseChatIsland(props: SharedCourseChatIslandProps) {
  return <SharedInteractionIsland {...props}>{admitted => <ChatPanel courseId={props.courseId} shareToken={props.slug}
    initialInput={props.initialInput} initialSend={props.initialSend} onInitialSendAccepted={props.onInitialSendAccepted}
    onComposerMount={props.onComposerMount} suggestedQuestions={props.suggestedQuestions} sendSuggestedQuestions={props.sendSuggestedQuestions}
    admitted={admitted} showTitle={false} showHistory={false} className="min-h-0 flex-1 border-0"
    onVideoPlay={(id, time) => { if (admitted) props.onVideoPlay(id, time); }}
    onComposerFocus={() => { if (admitted) props.onComposerFocus(); }} />}</SharedInteractionIsland>;
}
