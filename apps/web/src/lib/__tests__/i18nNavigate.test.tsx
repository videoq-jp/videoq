import { act, renderHook } from '@testing-library/react';
import { useNavigate } from 'react-router';
import { useI18nNavigate } from '@/lib/i18n';

vi.unmock('@/lib/i18n');

describe('localized navigation adapter', () => {
  it.each(['ja', 'en'] as const)('passes localized paths and options to a promise-returning router (%s)', async locale => {
    globalThis.__setMockLanguage(locale);
    const { result } = renderHook(() => ({ navigate: useI18nNavigate(), router: useNavigate() }));
    const router = vi.mocked(result.current.router).mockResolvedValue();
    await act(async () => { result.current.navigate('/videos?q=lecture#results', { replace: true }); });
    expect(router).toHaveBeenCalledWith(`${locale === 'en' ? '/en' : ''}/videos?q=lecture#results`, { replace: true });
  });

  it('passes a history delta unchanged instead of treating it as a localized path', () => {
    globalThis.__setMockLanguage('en');
    const { result } = renderHook(() => ({ navigate: useI18nNavigate(), router: useNavigate() }));
    const router = vi.mocked(result.current.router).mockReturnValue(undefined);
    act(() => result.current.navigate(-1));
    expect(router).toHaveBeenCalledWith(-1);
  });
});
