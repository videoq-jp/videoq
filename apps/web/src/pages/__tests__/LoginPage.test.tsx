import { render, screen, fireEvent } from '@testing-library/react';
import LoginPage from '@/pages/LoginPage';
import { apiClient } from '@/lib/api';
vi.mock('@/lib/api', () => ({ apiClient: { requestMagicLink: vi.fn(), loginWithGoogle: vi.fn() } }));
beforeEach(() => { vi.clearAllMocks(); globalThis.__setMockSearchParams(''); });
afterEach(() => globalThis.__setMockSearchParams(''));
it('requests a link and shows email instructions without asking for a password', async () => {
  vi.mocked(apiClient.requestMagicLink).mockResolvedValue(undefined);
  render(<LoginPage />);
  // eslint-disable-next-line no-restricted-syntax -- a password input has no ARIA role, so no role query can find it
  expect(document.querySelector('input[type=password]')).toBeNull();
  fireEvent.change(screen.getByLabelText(/auth.fields.email.label/), { target: { value: 'owner@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'auth.magicLink.submit' }));
  expect(await screen.findByRole('status')).toHaveTextContent('auth.magicLink.sent');
  expect(apiClient.requestMagicLink).toHaveBeenCalledExactlyOnceWith({ email: 'owner@example.test', callbackURL: '/' });
});
it('keeps the destination and allows retry after delivery errors', async () => {
  globalThis.__setMockSearchParams('next=%2Fsettings');
  vi.mocked(apiClient.requestMagicLink).mockRejectedValueOnce(new Error('Delivery failed')).mockResolvedValue(undefined);
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText(/auth.fields.email.label/), { target: { value: 'owner@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'auth.magicLink.submit' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Delivery failed');
  fireEvent.click(screen.getByRole('button', { name: 'auth.magicLink.submit' }));
  expect(await screen.findByRole('status')).toBeInTheDocument();
  expect(apiClient.requestMagicLink).toHaveBeenLastCalledWith({ email: 'owner@example.test', callbackURL: '/settings' });
});
