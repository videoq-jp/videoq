import { createRef } from 'react'
import { render } from '@testing-library/react'
import { plainChatAnswer, type ChatAnswer } from '@videoq/trpc/chat'
import type { Message } from '@/hooks/useChatMessages'
import * as parser from '@/lib/chat/parseMessageContent'
import { ChatMessagesView } from '../ChatMessagesView'
import { loadMessageBody } from '../MessageBody'

vi.mock('@/lib/chat/parseMessageContent', { spy: true })

beforeAll(() => loadMessageBody())

describe('ChatMessagesView while streaming (#2011)', () => {
  it('re-parses only the message being streamed, not the settled conversation', () => {
    const settled: Message[] = Array.from({ length: 100 }, (_, i) => i % 2
      ? { role: 'assistant', answer: plainChatAnswer(`Answer **${i}** with $x_${i}$`) }
      : { role: 'user', content: `Question ${i}` })
    const props = {
      isLoading: true, feedbackUpdatingIds: new Set<number>(), messagesContainerRef: createRef<HTMLDivElement>(),
      onVideoNavigate: vi.fn(), onFeedback: vi.fn(),
    }
    const streamed = (text: string): Message => ({ role: 'assistant', answer: plainChatAnswer(text) })
    const { rerender, container } = render(<ChatMessagesView {...props} messages={[...settled, streamed('Hel')]} />)
    const parse = vi.mocked(parser.parseMessageContent)
    parse.mockClear()

    // Same shape as useChatMessages: earlier messages keep their identity, the last one is replaced.
    for (const text of ['Hello', 'Hello wor', 'Hello world']) {
      rerender(<ChatMessagesView {...props} messages={[...settled, streamed(text)]} />)
    }

    expect(parse).toHaveBeenCalledTimes(3)
    expect(parse.mock.calls.map(([segments]) => (segments as ChatAnswer['segments'])[0].text)).toEqual(['Hello', 'Hello wor', 'Hello world'])
    expect(container.textContent).toContain('Hello world')
  })
})
