import { useEffect, useLayoutEffect, useRef } from 'react';
import { canReadCourseHistory } from '@/application/course-access';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api';
import { trpc } from '@/lib/trpc';

interface UseChatHistoryParams {
  courseId?: number;
  shareToken?: string;
  enabled: boolean;
  /** Pause private operations without discarding cached history. */
  admitted?: boolean;
}

export function useChatHistory({ courseId, shareToken, enabled, admitted = true }: UseChatHistoryParams) {
  // History is ordered by chat creation time and ID, newest first.
  const pageInput = { courseId: courseId!, limit: 100, offset: 0 };
  const access = useRef({ active: true, admitted, courseId, shareToken });
  useLayoutEffect(() => {
    if (access.current.courseId !== courseId || access.current.shareToken !== shareToken || access.current.admitted !== admitted) {
      access.current.active = false;
      access.current = { active: true, admitted, courseId, shareToken };
    } else access.current.active = true;
  }, [admitted, courseId, shareToken]);
  useLayoutEffect(() => () => { access.current.active = false; }, []);
  const canLoadHistory = admitted && enabled && canReadCourseHistory(courseId, shareToken);

  const historyQuery = useQuery(trpc.chat.history.queryOptions(pageInput, {
    enabled: canLoadHistory,
  }));

  useEffect(() => {
    if (enabled && historyQuery.error) {
      console.error('Failed to load history', historyQuery.error);
    }
  }, [enabled, historyQuery.error]);

  const exportHistoryCsvMutation = useMutation({
    mutationFn: async (current: typeof access.current) => {
      if (current !== access.current || !current.active || !current.admitted || current.courseId !== courseId || current.shareToken !== shareToken || !canReadCourseHistory(courseId, shareToken)) {
        return;
      }
      await apiClient.exportChatHistoryCsv(courseId!);
    },
    onError: (e) => {
      console.error('Failed to export CSV', e);
    },
  });

  return {
    history: historyQuery.data?.data ?? null,
    historyLoading: historyQuery.isLoading,
    historyError: historyQuery.error,
    exportHistoryCsv: () => exportHistoryCsvMutation.mutate(access.current),
    isExportingHistoryCsv: exportHistoryCsvMutation.isPending,
  };
}
