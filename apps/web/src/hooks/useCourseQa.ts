import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc';

const PLACEHOLDER_QUESTION_ID = '00000000-0000-4000-8000-000000000000';
export const COURSE_QA_PAGE_SIZE = 20;

export interface CourseQaQueryParams {
  courseId: number;
  shareSlug?: string;
  videoId?: number;
  /** Reads are only issued while the viewer is admitted and the panel is visible. */
  enabled: boolean;
  selected: string | null;
  search: string;
  sort: 'recent' | 'votes';
  unanswered: boolean;
  currentLecture: boolean;
  page: number;
  replyPage: number;
}

/** Course Q&A reads, writes and cache rules. The panel owns only UI state and lifecycle gating. */
export function useCourseQa({ courseId, shareSlug, videoId, enabled, selected, search, sort, unanswered, currentLecture, page, replyPage }: CourseQaQueryParams) {
  const queryClient = useQueryClient();
  const access = { courseId, ...(shareSlug ? { shareSlug } : {}) };
  const list = useQuery({
    ...trpc.qa.list.queryOptions({ ...access, search, sort, unanswered,
      ...(currentLecture && videoId ? { videoId } : {}), offset: page * COURSE_QA_PAGE_SIZE, limit: COURSE_QA_PAGE_SIZE }, { trpc: { abortOnUnmount: true } }),
    enabled: enabled && !selected,
  });
  const detail = useQuery({
    ...trpc.qa.get.queryOptions({ ...access,
      questionId: selected ?? PLACEHOLDER_QUESTION_ID, offset: replyPage * COURSE_QA_PAGE_SIZE, limit: COURSE_QA_PAGE_SIZE }, { trpc: { abortOnUnmount: true } }),
    enabled: enabled && !!selected,
  });
  const mutations = {
    ask: useMutation(trpc.qa.ask.mutationOptions()),
    reply: useMutation(trpc.qa.reply.mutationOptions()),
    updateQuestion: useMutation(trpc.qa.updateQuestion.mutationOptions()),
    deleteQuestion: useMutation(trpc.qa.deleteQuestion.mutationOptions()),
    updateReply: useMutation(trpc.qa.updateReply.mutationOptions()),
    deleteReply: useMutation(trpc.qa.deleteReply.mutationOptions()),
    vote: useMutation(trpc.qa.vote.mutationOptions()),
    feature: useMutation(trpc.qa.feature.mutationOptions()),
  };
  const isMutating = Object.values(mutations).some(mutation => mutation.isPending);
  /** Cancel in-flight reads for this course/share scope (e.g. when access is paused or the panel unmounts). */
  const cancelReads = useCallback(() => {
    void queryClient.cancelQueries({ ...trpc.qa.pathFilter(), predicate: query => query.queryKey.some(part => {
      if (!part || typeof part !== 'object' || !('input' in part)) return false;
      const input = part.input;
      return !!input && typeof input === 'object' && 'courseId' in input && input.courseId === courseId
        && ('shareSlug' in input ? input.shareSlug : undefined) === shareSlug;
    }) });
  }, [queryClient, courseId, shareSlug]);
  const invalidate = useCallback(() => queryClient.invalidateQueries(trpc.qa.pathFilter()), [queryClient]);
  return { access, list, detail, mutations, isMutating, cancelReads, invalidate };
}
