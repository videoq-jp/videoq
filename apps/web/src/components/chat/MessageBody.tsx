import { lazy, Suspense, type ComponentType } from 'react';
import { chatAnswerText } from '@videoq/trpc/chat';
import { MessageBodyFrame } from './MessageBodyFrame';
import type { MessageBodyProps } from './MessageBodyMarkdown';

type Renderer = ComponentType<MessageBodyProps>;

// react-markdown, micromark, remark-gfm and KaTeX (with its CSS and fonts) stay out of
// the video/chat route chunks until the first message is shown (#2008).
let loaded: Renderer | undefined;
let pending: Promise<{ default: Renderer }> | undefined;

/** Starts (or reuses) the Markdown renderer download. */
export function loadMessageBody(): Promise<{ default: Renderer }> {
  pending ??= import('./MessageBodyMarkdown').then(module => {
    loaded = module.MessageBodyMarkdown;
    return { default: module.MessageBodyMarkdown };
  }).catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}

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
  const Loaded = loaded;
  if (Loaded) return <Loaded {...props} />;
  return (
    <Suspense fallback={<MessageBodyFallback answer={props.answer} />}>
      <LazyMessageBody {...props} />
    </Suspense>
  );
}
