import { renderToStaticMarkup } from 'react-dom/server'
import { fireEvent, render, screen } from '@testing-library/react'
import LandingPage from '../LandingPage'

describe('LandingPage', () => {
  it('renders a native video with the original audience buttons and detail layout', () => {
    const { container } = render(<LandingPage staticDocument />)
    expect(container.querySelector('video')).toHaveAttribute('controls')
    expect(container.querySelector('video')).toHaveAttribute('preload', 'none')
    expect(screen.queryByRole('button', { name: 'landing.film.play' })).not.toBeInTheDocument()
    expect(container.querySelectorAll('.lp-use-detail')).toHaveLength(1)
    const panels = container.querySelectorAll<HTMLElement>('[data-public-use-panel]')
    expect(panels).toHaveLength(3)
    expect([...panels].filter(panel => !panel.hidden)).toHaveLength(1)
    expect(container.querySelectorAll('.lp-use-options button')).toHaveLength(3)
    expect(container.querySelector('.lp-use-detail > summary')).toBeNull()
    expect(container.querySelector('.lp-free-limits')).not.toBeNull()
  })

  it('switches pre-rendered audience content without mounting React', async () => {
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(<LandingPage staticDocument />)
    document.body.append(host)
    try {
      await import('../../public-document')
      const options = host.querySelectorAll<HTMLButtonElement>('[data-public-use]')
      for (const option of options) {
        fireEvent.click(option.querySelector('span')!)
        expect(option).toHaveAttribute('aria-pressed', 'true')
        const visible = [...host.querySelectorAll<HTMLElement>('[data-public-use-panel]')].filter(panel => !panel.hidden)
        expect(visible).toHaveLength(1)
        expect(visible[0].dataset.publicUsePanel).toBe(option.dataset.publicUse)
        expect([...options].filter(button => button.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
      }
    } finally { host.remove() }
  })

  it('keeps the legacy audience selection behavior', () => {
    const { container } = render(<LandingPage />)
    fireEvent.click(screen.getByRole('button', { name: 'landing.uses.training.label' }))
    expect(screen.getByRole('button', { name: 'landing.uses.training.label' })).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelectorAll('.lp-use-panel')).toHaveLength(1)
    expect(container.querySelector('.lp-use-panel h3')).toHaveTextContent('landing.uses.training.title')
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
