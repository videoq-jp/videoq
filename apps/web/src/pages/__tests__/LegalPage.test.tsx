import { render, screen } from '@testing-library/react'
import LegalPage from '@/pages/LegalPage'

describe('LegalPage', () => {
  it('renders terms of service', () => {
    render(<LegalPage page="terms" />)
    expect(screen.getByRole('heading', { name: 'legal.terms.title' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'legal.terms.sections.payment.title' })).toBeInTheDocument()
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
