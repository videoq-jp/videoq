import { renderHook } from '@testing-library/react';
import { useMeasuredPageReady } from '@/lib/useMeasuredPageReady';

const original = Object.getOwnPropertyDescriptor(performance, 'mark');
const mark = vi.fn();
beforeEach(() => {
  mark.mockClear();
  Object.defineProperty(performance, 'mark', { configurable: true, value: mark });
});
afterEach(() => {
  if (original) Object.defineProperty(performance, 'mark', original);
  else Reflect.deleteProperty(performance, 'mark');
});

it('does not record ordinary visits', () => {
  history.replaceState(null, '', '/guides');
  renderHook(() => useMeasuredPageReady('guide'));
  expect(mark).not.toHaveBeenCalled();
});
it('waits for page data and commits before recording lab readiness', () => {
  history.replaceState(null, '', '/pricing?measurement=test');
  const { rerender } = renderHook(({ ready }) => useMeasuredPageReady('pricing', ready), { initialProps: { ready: false } });
  expect(mark).not.toHaveBeenCalled();
  rerender({ ready: true });
  expect(mark).toHaveBeenCalledExactlyOnceWith('videoq:page:pricing:ready');
});
