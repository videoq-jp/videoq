import { render, screen } from '@testing-library/react'
import LegalPage from '@/pages/LegalPage'

describe('LegalPage', () => {
  it('renders terms of service', () => {
    render(<LegalPage page="terms" />)
    expect(screen.getByRole('heading', { name: 'legal.terms.title' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'legal.terms.sections.payment.title' })).toBeInTheDocument()
  })

  it('shows the revision notice and effective date only on the terms page', () => {
    const { unmount } = render(<LegalPage page="terms" />)
    expect(screen.getByRole('heading', { name: /legal\.terms\.notice\.title/ })).toBeInTheDocument()
    expect(screen.getByText('legal.terms.notice.body')).toBeInTheDocument()
    expect(screen.getByText('legal.terms.effective')).toBeInTheDocument()
    unmount()
    render(<LegalPage page="privacy" />)
    expect(screen.queryByText('legal.terms.notice.body')).not.toBeInTheDocument()
  })

  it('states the February 8, 2027 effective date, the announcement date and the renumbered sections in both locales', async () => {
    for (const [locale, date, announced] of [
      ['ja', '2027年2月8日', '2027年1月8日'],
      ['en', 'February 8, 2027', 'January 8, 2027'],
    ]) {
      const copy = (await import(`../../i18n/locales/${locale}/translation.json`)).default
      expect(copy.legal.terms.effective).toContain(date)
      expect(copy.legal.terms.notice.body).toContain(date)
      expect(copy.legal.terms.notice.title).toContain(announced)
      expect(copy.legal.terms.notice.body).toContain(announced)
      expect(copy.legal.terms.notice.body).toContain('548')
      for (const n of ['8', '13', '14']) expect(copy.legal.terms.notice.body).toContain(n)
    }
  })

  it('renders the Specified Commercial Transactions notice as a definition list', () => {
    render(<LegalPage page="scta" />)
    expect(screen.getByRole('heading', { name: 'legal.scta.title' })).toBeInTheDocument()
    expect(screen.getByText('legal.scta.fields.seller.label')).toBeInTheDocument()
    expect(screen.getByText('legal.scta.fields.email.value')).toBeInTheDocument()
  })

  it.each([
    ['terms', 'https://www.youtube.com/t/terms'],
    ['privacy', 'https://policies.google.com/privacy'],
  ] as const)('links the required YouTube policy from the Japanese and English %s copy', async (page, url) => {
    for (const locale of ['ja', 'en']) {
      const copy = (await import(`../../i18n/locales/${locale}/translation.json`)).default
      const text = JSON.stringify(copy.legal[page].sections)
      expect(text).toContain('YouTube API Services')
      expect(text).toContain(url)
    }
  })

  it('states Google revocation, Limited Use and the 30-day limit for channel verification in both locales (#2205)', async () => {
    for (const locale of ['ja', 'en']) {
      const copy = (await import(`../../i18n/locales/${locale}/translation.json`)).default
      const body: string = copy.legal.privacy.sections.googleData.body
      expect(body).toContain('https://security.google.com/settings/security/permissions')
      expect(body).toContain('https://developers.google.com/terms/api-services-user-data-policy')
      expect(body).toContain('Limited Use')
      expect(body).toContain('30')
    }
  })
})

describe('legal copy parity', () => {
  const keyPaths = (value: unknown, prefix = ''): string[] =>
    value && typeof value === 'object'
      ? Object.entries(value).flatMap(([k, v]) => keyPaths(v, `${prefix}${k}.`))
      : [prefix.slice(0, -1)]

  it('keeps the ja and en legal keys identical', async () => {
    const ja = (await import('../../i18n/locales/ja/translation.json')).default
    const en = (await import('../../i18n/locales/en/translation.json')).default
    expect(keyPaths(en.legal).sort()).toEqual(keyPaths(ja.legal).sort())
  })

  it('has terms section titles numbered in order in both locales', async () => {
    for (const locale of ['ja', 'en']) {
      const copy = (await import(`../../i18n/locales/${locale}/translation.json`)).default
      const titles = Object.values(copy.legal.terms.sections).map((s) => (s as { title: string }).title)
      titles.forEach((title, i) => expect(title.startsWith(`${i + 1}.`)).toBe(true))
    }
  })
})
