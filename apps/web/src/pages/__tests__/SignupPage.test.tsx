import { render, screen } from '@testing-library/react';
import SignupPage from '@/pages/SignupPage';
it('offers email link signup without password fields', () => {
  render(<SignupPage />);
  expect(screen.getByText('auth.signup.title')).toBeInTheDocument();
  expect(screen.getByLabelText(/auth.fields.email.label/)).toBeInTheDocument();
  // eslint-disable-next-line no-restricted-syntax -- a password input has no ARIA role, so no role query can find it
  expect(document.querySelector('input[type=password]')).toBeNull();
});
