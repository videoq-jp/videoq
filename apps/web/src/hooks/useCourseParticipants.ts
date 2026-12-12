import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type UseMutationOptions } from '@tanstack/react-query';
import { DELIVERY_POLL_WINDOW_MS, invitationDeliveryPollInterval } from '@/application/course-invitations';
import { features } from '@/lib/deployment';
import { appTrpcClient, trpc } from '@/lib/trpc';
import { refreshQuery } from '@/lib/cacheInvalidation';

export type ParticipantAction =
  | { kind: 'invite'; emails: string[] }
  | { kind: 'resend' | 'revoke'; invitationId: number }
  | { kind: 'remove'; userId: string };

async function runParticipantAction(courseId: number, action: ParticipantAction) {
  switch (action.kind) {
    case 'invite':
      return { kind: action.kind, courseId, ...await appTrpcClient.courseMemberships.invite.mutate({ courseId, emails: action.emails }) };
    case 'resend':
      return { ...action, courseId, ...await appTrpcClient.courseMemberships.resend.mutate({ courseId, invitationId: action.invitationId }) };
    case 'revoke':
      await appTrpcClient.courseMemberships.revoke.mutate({ courseId, invitationId: action.invitationId });
      return { ...action, courseId };
    case 'remove':
      await appTrpcClient.courseMemberships.removeMember.mutate({ courseId, userId: action.userId });
      return { ...action, courseId };
  }
}

export type ParticipantActionResult = Awaited<ReturnType<typeof runParticipantAction>>;

interface UseCourseParticipantsParams {
  courseId: number;
  enabled: boolean;
  mutation?: Pick<UseMutationOptions<ParticipantActionResult, Error, ParticipantAction>, 'onSuccess' | 'onSettled'>;
}

/** Participant list, membership operations and their cache rules for a course. */
export function useCourseParticipants({ courseId, enabled, mutation }: UseCourseParticipantsParams) {
  const queryClient = useQueryClient();
  // Email delivery runs in a server queue, so poll its status only for a bounded window after sending.
  const [trackDeliveryUntil, setTrackDeliveryUntil] = useState(0);
  const participantsQuery = useQuery({
    ...trpc.courseMemberships.participants.queryOptions({ courseId }),
    enabled,
    refetchInterval: query => invitationDeliveryPollInterval({
      enabled: enabled && features.emailDelivery, now: Date.now(), until: trackDeliveryUntil,
      invitations: query.state.data?.invitations,
    }),
  });
  const operation = useMutation({
    mutationFn: (action: ParticipantAction) => runParticipantAction(courseId, action),
    ...mutation,
    onSuccess: async (...args) => {
      const [result] = args;
      if (result.kind === 'invite' || result.kind === 'resend') setTrackDeliveryUntil(Date.now() + DELIVERY_POLL_WINDOW_MS);
      await mutation?.onSuccess?.(...args);
    },
  });

  /**
   * Bring the participants cache in line with a finished operation.
   * Invites/resends refetch (or only mark stale when `refetch` is false); revoke/remove patch the cache.
   */
  const syncCache = useCallback(async (result: ParticipantActionResult, { refetch, isActive }: { refetch: boolean; isActive: () => boolean }) => {
    const filter = trpc.courseMemberships.participants.queryFilter({ courseId: result.courseId });
    if (result.kind === 'invite' || result.kind === 'resend') {
      if (refetch) await refreshQuery(queryClient, filter);
      else await queryClient.invalidateQueries({ ...filter, refetchType: 'none' });
      return;
    }
    await queryClient.cancelQueries(filter);
    if (!isActive()) return;
    queryClient.setQueryData(trpc.courseMemberships.participants.queryKey({ courseId: result.courseId }), current => {
      if (!current) return current;
      return result.kind === 'remove'
        ? { ...current, members: current.members.filter(member => member.user_id !== result.userId) }
        : { ...current, invitations: current.invitations.map(invitation => invitation.id === result.invitationId
          ? { ...invitation, status: 'revoked' as const } : invitation) };
    });
  }, [queryClient]);

  const stopDeliveryTracking = useCallback(() => setTrackDeliveryUntil(0), []);

  return { participantsQuery, operation, syncCache, stopDeliveryTracking };
}
