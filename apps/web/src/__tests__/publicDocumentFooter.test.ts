import { renderPublicDocument } from '@/entry-public-document'

// The static documents have no session, so they must keep showing the
// signed-out links. Only the app shell hides them for signed-in visitors.
function footerOf(html: string) {
  return html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
}

describe('static public documents keep the signed-out footer links', () => {
  it.each([
    ['/pricing', 'ja'],
    ['/pricing', 'en'],
    ['/guides', 'ja'],
    ['/terms', 'en'],
  ] as const)('%s (%s) links to login and signup', async (path, locale) => {
    const footer = footerOf(await renderPublicDocument(path, locale))
    expect(footer).toContain('<footer')
    expect(footer).toMatch(/href="[^"]*\/login"/)
    expect(footer).toMatch(/href="[^"]*\/signup"/)
  })
})
