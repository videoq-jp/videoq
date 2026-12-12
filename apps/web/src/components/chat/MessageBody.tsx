import { lazy, Suspense } from 'react';
import { chatAnswerText } from '@videoq/trpc/chat';
import { MessageBodyFrame } from './MessageBodyFrame';
import type { MessageBodyProps } from './MessageBodyMarkdown';
import { LoadedMessageBody, loadMessageBody } from './loadMessageBody';

const LazyMessageBody = lazy(loadMessageBody);

/** Plain text in the same frame, so the bubble keeps its content while the renderer loads. */
export function MessageBodyFallback({ answer }: Pick<MessageBodyProps, 'answer'>) {
  return (
    <MessageBodyFrame>
      <p data-message-body-fallback="">{chatAnswerText(answer)}</p>
    </MessageBodyFrame>
  );
}

export function MessageBody(props: MessageBodyProps) {
  if (LoadedMessageBody) return <LoadedMessageBody {...props} />;
  return (
    <Suspense fallback={<MessageBodyFallback answer={props.answer} />}>
      <LazyMessageBody {...props} />
    </Suspense>
  );
}
