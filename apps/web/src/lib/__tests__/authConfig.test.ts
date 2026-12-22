import { isPublicAuthPath } from '@/lib/authConfig'

describe('isPublicAuthPath', () => {
  it('treats the marketing homepage as public', () => {
    expect(isPublicAuthPath('/')).toBe(true)
  })

  it('does not treat every path as public just because it starts with /', () => {
    expect(isPublicAuthPath('/videos')).toBe(false)
    expect(isPublicAuthPath('/settings')).toBe(false)
  })

  it('keeps existing public prefixes', () => {
    expect(isPublicAuthPath('/login')).toBe(true)
    expect(isPublicAuthPath('/teaching/connect')).toBe(true)
    expect(isPublicAuthPath('/docs/openai')).toBe(false)
    expect(isPublicAuthPath('/pricing')).toBe(true)
  })

  it('lets anonymous visitors open public courses but not similar paths (#2178)', () => {
    expect(isPublicAuthPath('/c/intro-ai')).toBe(true)
    expect(isPublicAuthPath('/courses')).toBe(false)
    expect(isPublicAuthPath('/cx/intro-ai')).toBe(false)
  })
})
