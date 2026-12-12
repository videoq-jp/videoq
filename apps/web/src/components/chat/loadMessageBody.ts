import type { ComponentType } from 'react';
import type { MessageBodyProps } from './MessageBodyMarkdown';

export type MessageBodyRenderer = ComponentType<MessageBodyProps>;

// react-markdown, micromark, remark-gfm and KaTeX (with its CSS and fonts) stay out of
// the video/chat route chunks until the first message is shown (#2008).

/** The renderer once downloaded (live binding), so later bubbles render without suspending. */
export let LoadedMessageBody: MessageBodyRenderer | undefined;
let pending: Promise<{ default: MessageBodyRenderer }> | undefined;

/** Starts (or reuses) the Markdown renderer download. */
export function loadMessageBody(): Promise<{ default: MessageBodyRenderer }> {
  pending ??= import('./MessageBodyMarkdown').then(
    module => {
      LoadedMessageBody = module.MessageBodyMarkdown;
      return { default: module.MessageBodyMarkdown };
    },
    (error: unknown) => {
      pending = undefined;
      throw error;
    },
  );
  return pending;
}
