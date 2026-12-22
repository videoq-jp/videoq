import { render, screen } from '@testing-library/react'
import { plainChatAnswer } from '@videoq/trpc/chat'
import { MessageBody } from '@/components/chat/MessageBody'

// KaTeX output is third-party markup without a usable role in jsdom (TESTING.md exception).
// eslint-disable-next-line no-restricted-syntax, testing-library/no-node-access -- KaTeX markup
const renderedMath = () => document.querySelector('.katex')

describe('MessageBody on-demand renderer', () => {
  it('shows the answer text in the message frame until Markdown and KaTeX have loaded', { timeout: 20000 }, async () => {
    const answer = plainChatAnswer('**Bold** and $x^2$')
    render(<MessageBody answer={answer} onVideoNavigate={vi.fn()} />)

    const fallback = screen.getByText('**Bold** and $x^2$')
    // The frame is an unlabeled styling wrapper; it must match the loaded body so the bubble keeps its size.
    // eslint-disable-next-line testing-library/no-node-access -- no role or label identifies the frame
    expect(fallback.parentElement).toHaveClass('text-std-17N-170')
    expect(renderedMath()).toBeNull()

    // The first transform of Markdown and KaTeX can be slow under the test runner.
    expect(await screen.findByText('Bold', {}, { timeout: 15000 })).toHaveProperty('tagName', 'STRONG')
    expect(screen.queryByText('**Bold** and $x^2$')).not.toBeInTheDocument()
    expect(renderedMath()).toBeInTheDocument()
  })

  it('renders synchronously once the renderer has been loaded', () => {
    render(<MessageBody answer={plainChatAnswer('*again*')} onVideoNavigate={vi.fn()} />)
    expect(screen.getByText('again')).toHaveProperty('tagName', 'EM')
  })
})
