import { consentDestination } from '@/lib/consentRequest';

describe('consentDestination', () => {
  it('shows the host the user is sent to, not the client-chosen name', () => {
    expect(consentDestination('https://evil.example/callback?x=1')).toBe('evil.example');
    expect(consentDestination('http://127.0.0.1:33418/cb')).toBe('127.0.0.1:33418');
  });
  it('shows only the scheme for native app callbacks', () => {
    expect(consentDestination('com.example.app://oauth/callback')).toBe('com.example.app://');
  });
  it('returns null when there is nothing trustworthy to show', () => {
    expect(consentDestination(null)).toBeNull();
    expect(consentDestination('')).toBeNull();
    expect(consentDestination('not a url')).toBeNull();
  });
});
