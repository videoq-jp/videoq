import { act, renderHook, waitFor } from '@testing-library/react';
import { useChatConversations } from '../useChatConversations';
const id = '12345678-1234-4234-8234-123456789012';
const key = 'conversation-admission-test';
beforeEach(() => {
  localStorage.setItem(key, JSON.stringify({ selected: { id, restore: true }, knownIds: [id] }));
});
afterEach(() => localStorage.removeItem(key));
it('defers list and conversation restoration until admission and retains selection while paused', async () => {
  const list = vi.fn().mockResolvedValue({ data: [], hasMore: false });
  const detail = vi.fn().mockResolvedValue({ turns: [], hasMore: false, isGenerating: false });
  globalThis.__setTrpcHandler('chat.conversations', list); globalThis.__setTrpcHandler('chat.conversation', detail);
  const { result, rerender } = renderHook(({ admitted }) => useChatConversations({ courseId: 7, storageKey: key, showList: true, admitted }), { initialProps: { admitted: false } });
  expect(list).not.toHaveBeenCalled(); expect(detail).not.toHaveBeenCalled();
  act(() => { result.current.startNew(); result.current.select('other'); }); expect(result.current.selected.id).toBe(id);
  rerender({ admitted: true }); await waitFor(() => expect(detail).toHaveBeenCalledTimes(1)); await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
  rerender({ admitted: false }); expect(result.current.selected).toEqual({ id, restore: true });
  act(() => result.current.remember()); expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ selected: { id, restore: true }, knownIds: [id] });
});
it('does not request deletion confirmation or mutate while paused', async () => {
  const remove = vi.fn(); globalThis.__setTrpcHandler('chat.deleteConversation', remove);
  const { result } = renderHook(() => useChatConversations({ courseId: 7, storageKey: key, showList: false, admitted: false }));
  await act(async () => result.current.remove(id)); expect(remove).not.toHaveBeenCalled(); expect(result.current.selected.id).toBe(id);
});

it('blocks manual retry and pagination while paused and permits retry after admission', async () => {
  const list = vi.fn().mockResolvedValue({ data: [], hasMore: false });
  const detail = vi.fn().mockResolvedValue({ turns: [], hasMore: false, isGenerating: false });
  globalThis.__setTrpcHandler('chat.conversations', list); globalThis.__setTrpcHandler('chat.conversation', detail);
  const { result, rerender } = renderHook(({ admitted }) => useChatConversations({ courseId: 7, storageKey: key, showList: true, admitted }), { initialProps: { admitted: false } });
  await act(async () => {
    await result.current.list.refetch(); await result.current.list.fetchNextPage(); await result.current.list.fetchPreviousPage();
    await result.current.detail.refetch(); await result.current.detail.fetchNextPage(); await result.current.detail.fetchPreviousPage();
  });
  expect(list).not.toHaveBeenCalled(); expect(detail).not.toHaveBeenCalled();
  rerender({ admitted: true }); await waitFor(() => expect(detail).toHaveBeenCalledTimes(1)); await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
  await act(async () => { await result.current.detail.refetch(); await result.current.list.refetch(); });
  expect(detail).toHaveBeenCalledTimes(2); expect(list).toHaveBeenCalledTimes(2);
  const retry = result.current.detail.refetch; rerender({ admitted: false });
  await act(async () => { await retry(); }); expect(detail).toHaveBeenCalledTimes(2);
});
