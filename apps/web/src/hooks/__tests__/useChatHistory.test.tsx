import { trpcMock } from '@test/trpc'
import { act, renderHook, waitFor } from '@testing-library/react';
import { apiClient, ApiError } from '@/lib/api';
import { useChatHistory } from '@/hooks/useChatHistory';
const history = { data: [], meta: { total: 0, limit: 100, offset: 0 } };
afterEach(() => vi.restoreAllMocks());
it('pauses private reads and CSV export until admission resumes', async () => {
  const read = trpcMock('chat.history').mockResolvedValue(history), download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  globalThis.__setTrpcHandler('chat.history', read);
  const { result, rerender } = renderHook(({ admitted }) => useChatHistory({ courseId: 7, enabled: true, admitted }), { initialProps: { admitted: false } });
  await act(async () => result.current.exportHistoryCsv()); expect(read).not.toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
  rerender({ admitted: true }); await waitFor(() => expect(result.current.history).toEqual([]));
  await act(async () => result.current.exportHistoryCsv()); await waitFor(() => expect(download).toHaveBeenCalledExactlyOnceWith(7, expect.any(AbortSignal)));
  rerender({ admitted: false }); expect(result.current.history).toEqual([]);
  await act(async () => result.current.exportHistoryCsv()); expect(download).toHaveBeenCalledTimes(1);
});
it('keeps export available under legacy defaults even if the history tab is closed', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result } = renderHook(() => useChatHistory({ courseId: 7, enabled: false }));
  await act(async () => result.current.exportHistoryCsv()); await waitFor(() => expect(download).toHaveBeenCalledExactlyOnceWith(7, expect.any(AbortSignal)));
});
it('ignores an export callback after its hook is unmounted', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result, unmount } = renderHook(() => useChatHistory({ courseId: 7, enabled: false })); const exportCsv = result.current.exportHistoryCsv;
  unmount(); await act(async () => exportCsv()); expect(download).not.toHaveBeenCalled();
});
it('reports a failed CSV export to the user and clears it on the next attempt', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv')
    .mockRejectedValueOnce(new ApiError('Failed to export CSV (HTTP 500)', 'CHAT_HISTORY_EXPORT_FAILED'))
    .mockResolvedValueOnce(undefined);
  const { result } = renderHook(() => useChatHistory({ courseId: 7, enabled: false }));
  expect(result.current.exportHistoryCsvFailed).toBe(false);
  await act(async () => result.current.exportHistoryCsv());
  await waitFor(() => expect(result.current.exportHistoryCsvFailed).toBe(true));
  await act(async () => result.current.exportHistoryCsv());
  await waitFor(() => expect(download).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(result.current.exportHistoryCsvFailed).toBe(false));
});
it('never exports public shared history', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result } = renderHook(() => useChatHistory({ courseId: 7, shareToken: 'public', enabled: true }));
  await act(async () => result.current.exportHistoryCsv()); expect(download).not.toHaveBeenCalled();
});
it('does not export a queued old course operation after the course changes', async () => {
  const download = vi.spyOn(apiClient, 'exportChatHistoryCsv').mockResolvedValue(undefined);
  const { result, rerender } = renderHook(({ courseId }) => useChatHistory({ courseId, enabled: false }), { initialProps: { courseId: 7 } });
  act(() => { void result.current.exportHistoryCsv(); });
  rerender({ courseId: 8 });
  await act(() => Promise.resolve()); expect(download).not.toHaveBeenCalled();
});

type HistoryHook = { rerender: (props: { admitted: boolean; courseId: number }) => void; unmount: () => void };
const interruptExport: Record<'pause' | 'course' | 'unmount', (hook: HistoryHook) => void> = {
  pause: hook => hook.rerender({ admitted: false, courseId: 7 }),
  course: hook => hook.rerender({ admitted: true, courseId: 8 }),
  unmount: hook => hook.unmount(),
};
it.each(['pause', 'course', 'unmount'] as const)('aborts an active CSV request on %s', async reason => {
  let signal: AbortSignal | undefined;
  vi.spyOn(apiClient, 'exportChatHistoryCsv').mockImplementation((_id, requestSignal) => new Promise((_, reject) => {
    signal = requestSignal; requestSignal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  }));
  const { result, rerender, unmount } = renderHook(({ admitted, courseId }) => useChatHistory({ courseId, admitted, enabled: false }), { initialProps: { admitted: true, courseId: 7 } });
  act(() => result.current.exportHistoryCsv()); await waitFor(() => expect(signal).toBeDefined());
  interruptExport[reason]({ rerender, unmount });
  expect(signal?.aborted).toBe(true); await act(() => Promise.resolve());
});
