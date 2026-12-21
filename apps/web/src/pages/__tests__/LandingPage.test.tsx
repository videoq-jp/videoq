import { renderToStaticMarkup } from 'react-dom/server'
import { fireEvent, render, screen, within } from '@testing-library/react'
import LandingPage from '@/pages/LandingPage'

describe('LandingPage', () => {
  it('renders the original video overlay and audience button layout', () => {
    const { container } = render(<LandingPage staticDocument />)
    // <video> has no ARIA role; querying the element is the only way to check its attributes.
    // eslint-disable-next-line no-restricted-syntax, testing-library/no-container, testing-library/no-node-access
    const video = container.querySelector('video')
    expect(video).not.toHaveAttribute('controls')
    expect(video).toHaveAttribute('preload', 'none')
    expect(screen.getByRole('button', { name: 'landing.film.play' })).toBeInTheDocument()
    // Hidden panels are excluded from the accessibility tree, so only one use title is exposed.
    expect(screen.getAllByRole('heading', { level: 3, name: /^landing\.uses\..*\.title$/ })).toHaveLength(1)
    expect(within(screen.getByRole('group', { name: 'landing.uses.select' })).getAllByRole('button')).toHaveLength(3)
    expect(screen.getByText('landing.free.processing')).toBeInTheDocument()
  })

  it('switches pre-rendered audience content without mounting React', async () => {
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(<LandingPage staticDocument />)
    document.body.append(host)
    try {
      await import('@/public-document')
      const options = within(host).getAllByRole('button', { name: /^landing\.uses\..*\.label$/ })
      for (const option of options) {
        // eslint-disable-next-line no-restricted-syntax -- a user clicks the label text inside the button; the click must bubble from the inner span
        fireEvent.click(option.querySelector('span')!)
        expect(option).toHaveAttribute('aria-pressed', 'true')
        // eslint-disable-next-line no-restricted-syntax -- the audience panels are unnamed, role-less containers toggled with `hidden`; the static-document script owns this data attribute
        const visible = [...host.querySelectorAll<HTMLElement>('[data-public-use-panel]')].filter(panel => !panel.hidden)
        expect(visible).toHaveLength(1)
        expect(visible[0].dataset.publicUsePanel).toBe(option.dataset.publicUse)
        expect([...options].filter(button => button.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
      }
    } finally { host.remove() }
  })

  it('keeps the legacy audience selection behavior', () => {
    render(<LandingPage />)
    fireEvent.click(screen.getByRole('button', { name: 'landing.uses.training.label' }))
    expect(screen.getByRole('button', { name: 'landing.uses.training.label' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByRole('heading', { level: 3, name: /^landing\.uses\..*\.title$/ })).toEqual([
      screen.getByRole('heading', { level: 3, name: 'landing.uses.training.title' }),
    ])
  })

  it('renders the product heading, not a login heading', () => {
    render(<LandingPage />)

    expect(screen.getByRole('heading', { level: 1, name: /landing\.title.*landing\.titleAccent/ })).toBeInTheDocument()
    expect(screen.queryByText('auth.login.title')).not.toBeInTheDocument()
  })

  it('links to signup, login, and pricing', () => {
    render(<LandingPage />)

    expect(screen.getAllByRole('link', { name: 'landing.start' })[0]).toHaveAttribute('href', '/signup')
    expect(screen.getByRole('link', { name: 'landing.login' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: /landing\.next\.pricing\.title/ })).toHaveAttribute(
      'href',
      '/pricing',
    )
  })

  it('links to the no-signup sample course instead of embedding a chat', () => {
    const { container } = render(<LandingPage />)

    expect(screen.getByRole('heading', { level: 2, name: 'landing.film.title' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'landing.film.play' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'landing.tryDemo' })[0]).toHaveAttribute('href', '/try')
    expect(screen.getByRole('list', { name: 'landing.film.stepsLabel' }).children).toHaveLength(4)
    expect(screen.getAllByRole('link', { name: 'landing.tryOwn' })[0]).toHaveAttribute('href', '/signup')
    expect(container.innerHTML).not.toContain('/share/')
    expect(container.textContent).not.toMatch(/yobinori|aicia|ヨビノリ/i)
  })

  it('does not mention a public repository or society journal', () => {
    const { container } = render(<LandingPage />)
    expect(container.textContent).not.toMatch(/github/i)
    expect(container.textContent).not.toMatch(/情報処理学会|ipsj/i)
  })
})
