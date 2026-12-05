import { render, screen } from '@testing-library/react'
import { ErrorMessage } from '../ErrorMessage'

describe('ErrorMessage', () => {
  it('should render error message when message is provided', () => {
    render(<ErrorMessage message="Test error message" />)

    expect(screen.getByText('Test error message')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveAttribute('data-type', 'error')
    expect(screen.getByRole('alert')).toHaveAttribute('data-slot', 'notification-banner')
  })

  it('should not render when message is null', () => {
    const { container } = render(<ErrorMessage message={null} />)

    expect(container.firstChild).toBeNull()
  })

  it('preserves the heading and explanation while localizing the icon', () => {
    render(<ErrorMessage message="Please try again" title="Could not load videos" iconLabel="Error" />)
    expect(screen.getByRole('img')).toHaveAccessibleName('Error')
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load videos')
    expect(screen.getByRole('alert')).toHaveTextContent('Please try again')
  })

  it('should not render when message is empty string', () => {
    const { container } = render(<ErrorMessage message="" />)

    expect(container.firstChild).toBeNull()
  })
})
