import { assertProductionApiUrl } from '../../../api-url-env'

describe('assertProductionApiUrl', () => {
  it.each([undefined, '', '   '])('fails a production build when VITE_API_URL is %j', value => {
    expect(() => assertProductionApiUrl('build', 'production', value)).toThrow(/VITE_API_URL must be set/)
  })

  it('accepts a configured production API URL', () => {
    expect(() => assertProductionApiUrl('build', 'production', '/api')).not.toThrow()
  })

  it.each([['serve', 'development'], ['serve', 'production'], ['build', 'development']] as const)(
    'keeps the development fallback for %s/%s', (command, mode) => {
      expect(() => assertProductionApiUrl(command, mode, undefined)).not.toThrow()
    },
  )
})
