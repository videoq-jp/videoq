import { render, screen } from '@testing-library/react'
import { MessageAlert } from '../MessageAlert'

describe('MessageAlert', () => {
  it('should render error message', () => {
    render(<MessageAlert message="Error occurred" type="error" />)

    expect(screen.getByText('Error occurred')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveAttribute('data-type', 'error')
    expect(screen.getByRole('img')).toHaveAccessibleName('エラー')
  })

  it.each(['error', 'success', 'warning'] as const)('accepts a localized %s icon label without changing its message', type => {
    render(<MessageAlert message="Notice content" type={type} iconLabel="Localized notification" role="status" />)
    expect(screen.getByRole('img')).toHaveAccessibleName('Localized notification')
    expect(screen.getByRole('status')).toHaveTextContent('Notice content')
    expect(screen.getByRole('status')).not.toHaveAttribute('iconLabel')
  })

  it('should render success message', () => {
    render(<MessageAlert message="Success!" type="success" />)

    expect(screen.getByText('Success!')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveAttribute('data-type', 'success')
  })
})
