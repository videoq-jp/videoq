import { render, screen, within } from '@testing-library/react'
import { AppFooter } from '@/components/layout/AppFooter'
import { AppPageShell } from '@/components/layout/AppPageShell'

// The header carries its own login link, so look inside the footer only.
const authLinks = () => {
  const footer = within(screen.getByRole('contentinfo'))
  return [
    footer.queryByRole('link', { name: 'auth.login.submit' }),
    footer.queryByRole('link', { name: 'auth.signup.submit' }),
  ]
}

describe('AppFooter auth links', () => {
  it('keeps login and signup when it is not told the session (static public documents)', () => {
    render(<AppFooter />)
    expect(authLinks().every(Boolean)).toBe(true)
  })

  it('hides them when asked to', () => {
    render(<AppFooter showAuthLinks={false} />)
    expect(authLinks().some(Boolean)).toBe(false)
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'navigation.home' })).toBeInTheDocument()
  })
})

describe('AppPageShell footer', () => {
  it('omits login and signup for a signed-in visitor', () => {
    globalThis.__setMockAuthSession({ user: { id: '1', name: 'u', email: 'u@example.com' } })
    render(<AppPageShell>content</AppPageShell>)
    expect(authLinks().some(Boolean)).toBe(false)
  })

  it('omits them while the session is loading, so they do not flash', () => {
    globalThis.__setMockAuthSession(null, true)
    render(<AppPageShell>content</AppPageShell>)
    expect(authLinks().some(Boolean)).toBe(false)
  })

  it('shows them to a visitor who is not signed in', () => {
    globalThis.__setMockAuthSession(null)
    render(<AppPageShell>content</AppPageShell>)
    expect(authLinks().every(Boolean)).toBe(true)
  })
})
