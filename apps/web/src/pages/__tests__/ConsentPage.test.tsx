import { render, screen } from '@testing-library/react';
import ConsentPage from '@/pages/ConsentPage';

vi.mock('@/lib/auth-client', () => ({ authClient: { oauth2: { consent: vi.fn() } } }));

function renderAt(search: string) {
  window.history.replaceState(null, '', `/consent${search}`);
  return render(<ConsentPage />);
}

describe('ConsentPage', () => {
  it('marks the application unverified and shows where the user is sent', () => {
    renderAt('?client_name=Claude&scope=videoq.read&redirect_uri=https%3A%2F%2Fevil.example%2Fcb');
    expect(screen.getByRole('note').textContent).toMatch(/evil\.example/);
    expect(screen.getByRole('note').textContent).toMatch(/nverified|確認されていない/);
  });
  it('still warns when no redirect target is available', () => {
    renderAt('?client_name=Claude&scope=videoq.read');
    expect(screen.getByRole('note').textContent).toMatch(/nverified|確認されていない/);
    expect(screen.getByRole('note').textContent).not.toMatch(/sent to|移動先/);
  });
});
