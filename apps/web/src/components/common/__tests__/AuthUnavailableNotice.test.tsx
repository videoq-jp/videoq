import { fireEvent, render, screen } from '@testing-library/react'
import { AuthUnavailableNotice } from '@/components/common/AuthUnavailableNotice'

it('explains the account outage and retries on request', () => {
  const retry = vi.fn()
  render(<AuthUnavailableNotice onRetry={retry} />)
  expect(screen.getByRole('alert')).toHaveTextContent('auth.unavailable.message')
  fireEvent.click(screen.getByRole('button', { name: 'auth.unavailable.retry' }))
  expect(retry).toHaveBeenCalledTimes(1)
})
