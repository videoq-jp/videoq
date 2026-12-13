import { render, screen } from '@testing-library/react';
import SignupPage from '@/pages/SignupPage';
it('offers email link signup without password fields', () => {
  render(<SignupPage />);
  expect(screen.getByText('auth.signup.title')).toBeInTheDocument();
  expect(screen.getByLabelText(/auth.fields.email.label/)).toBeInTheDocument();
  expect(document.querySelector('input[type=password]')).toBeNull();
});
