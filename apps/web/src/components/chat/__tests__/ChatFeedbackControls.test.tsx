import { fireEvent, render, screen, within } from '@testing-library/react'
import { ChatMessageBubble } from '@/components/chat/ChatMessageBubble'
import type { Message } from '@/hooks/useChatMessages'

const answer = { segments: [{ text: 'Answer', sourceIds: [] }], sources: [] }
function renderBubble(message: Partial<Message>) {
  const onFeedback = vi.fn().mockResolvedValue(undefined)
  render(<ChatMessageBubble message={{ role: 'assistant', answer, chatLogId: 42, ...message } as Message}
    isFeedbackUpdating={false} onVideoNavigate={vi.fn()} onFeedback={onFeedback} />)
  return onFeedback
}

describe('chat feedback controls', () => {
  it('asks for a rating before one is given and offers no reasons', () => {
    renderBubble({ feedback: null })
    expect(screen.getByText('chat.feedbackPrompt')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'chat.feedbackReasonLabel' })).not.toBeInTheDocument()
  })
  it('sends good and bad ratings from the rating buttons', () => {
    const onFeedback = renderBubble({ feedback: null })
    fireEvent.click(screen.getByRole('button', { name: 'chat.feedbackGood' }))
    fireEvent.click(screen.getByRole('button', { name: 'chat.feedbackBad' }))
    expect(onFeedback.mock.calls).toEqual([[42, 'good'], [42, 'bad']])
  })
  it('thanks the learner after a good rating without asking for a reason', () => {
    renderBubble({ feedback: 'good' })
    expect(screen.getByText('chat.feedbackThanks')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'chat.feedbackReasonLabel' })).not.toBeInTheDocument()
  })
  it('offers optional reasons after a bad rating and sends the chosen one', () => {
    const onFeedback = renderBubble({ feedback: 'bad', feedbackReason: 'other' })
    const group = screen.getByRole('group', { name: 'chat.feedbackReasonLabel' })
    expect(within(group).getAllByRole('button')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'chat.feedbackReasons.other' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'chat.feedbackReasons.incorrect' }))
    expect(onFeedback).toHaveBeenCalledWith(42, 'bad', 'incorrect')
  })
})
