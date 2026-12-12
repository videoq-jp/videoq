import { vi } from 'vitest'

/**
 * Replace `window.location.assign` with a spy so redirect paths (Stripe checkout,
 * billing portal, …) can be asserted without navigating jsdom.
 * Call `restore()` after the test to put the original location back.
 */
export function mockLocationAssign() {
  const original = window.location
  const assign = vi.fn<(url: string | URL) => void>()
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...original, assign },
  })
  return {
    assign,
    restore: () => Object.defineProperty(window, 'location', { configurable: true, value: original }),
  }
}
