import { render, screen } from '@testing-library/react'
import { plainChatAnswer } from '@videoq/trpc/chat'
import { MessageBody } from '@/components/chat/MessageBody'

describe('MessageBody on-demand renderer', () => {
  it('shows the answer text in the message frame until Markdown and KaTeX have loaded', { timeout: 20000 }, async () => {
    const answer = plainChatAnswer('**Bold** and $x^2$')
    const { container } = render(<MessageBody answer={answer} onVideoNavigate={vi.fn()} />)

    const fallback = container.querySelector('[data-message-body-fallback]')
    expect(fallback).toHaveTextContent('**Bold** and $x^2$')
    expect(fallback?.parentElement).toHaveClass('text-std-17N-170')
    expect(container.querySelector('.katex')).toBeNull()

    // The first transform of Markdown and KaTeX can be slow under the test runner.
    expect(await screen.findByText('Bold', {}, { timeout: 15000 })).toHaveProperty('tagName', 'STRONG')
    expect(container.querySelector('[data-message-body-fallback]')).toBeNull()
    expect(container.querySelector('.katex')).toBeInTheDocument()
  })

  it('renders synchronously once the renderer has been loaded', () => {
    const { container } = render(<MessageBody answer={plainChatAnswer('*again*')} onVideoNavigate={vi.fn()} />)
    expect(container.querySelector('em')).toHaveTextContent('again')
  })
})
