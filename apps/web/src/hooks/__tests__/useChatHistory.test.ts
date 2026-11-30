import { act, renderHook, waitFor } from '@testing-library/react';
import { apiClient } from '@/lib/api';
import { useChatHistory } from '../useChatHistory';
const history = { data: [], meta: { total: 0, limit: 100, offset: 0 } };
afterEach(() => vi.restoreAllMocks());
it('pauses private reads and CSV export until admission resumes', async () => {
  const read = vi.fn().mockResolvedValue(history), download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  globalThis.__setTrpcHandler('chat.history', read);
  const { result, rerender } = renderHook(({ admitted }) => useChatHistory({ courseId: 7, enabled: true, admitted }), { initialProps: { admitted: false } });
  await act(async () => result.current.exportHistoryCsv()); expect(read).not.toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
  rerender({ admitted: true }); await waitFor(() => expect(result.current.history).toEqual([]));
  await act(async () => result.current.exportHistoryCsv()); await waitFor(() => expect(download).toHaveBeenCalledExactlyOnceWith(7));
  rerender({ admitted: false }); expect(result.current.history).toEqual([]);
  await act(async () => result.current.exportHistoryCsv()); expect(download).toHaveBeenCalledTimes(1);
});
it('keeps export available under legacy defaults even if the history tab is closed', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result } = renderHook(() => useChatHistory({ courseId: 7, enabled: false }));
  await act(async () => result.current.exportHistoryCsv()); await waitFor(() => expect(download).toHaveBeenCalledExactlyOnceWith(7));
});
it('ignores an export callback after its hook is unmounted', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result, unmount } = renderHook(() => useChatHistory({ courseId: 7, enabled: false })); const exportCsv = result.current.exportHistoryCsv;
  unmount(); await act(async () => exportCsv()); expect(download).not.toHaveBeenCalled();
});
it('never exports public shared history', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result } = renderHook(() => useChatHistory({ courseId: 7, shareToken: 'public', enabled: true }));
  await act(async () => result.current.exportHistoryCsv()); expect(download).not.toHaveBeenCalled();
});
it('does not export a queued old course operation after the course changes', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result, rerender } = renderHook(({ courseId }) => useChatHistory({ courseId, enabled: false }), { initialProps: { courseId: 7 } });
  act(() => { result.current.exportHistoryCsv(); rerender({ courseId: 8 }); });
  await act(async () => {}); expect(download).not.toHaveBeenCalled();
});
