import { useQueryClient, useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Course as VideoCourse } from '@videoq/trpc';
import { addLocalePrefix } from '@/lib/i18n';
import { type Locale } from '@/i18n/config';
import { handleAsyncError } from '@/lib/utils/errorHandling';
import { appTrpcClient, trpc } from '@/lib/trpc';
import { trackLandingEvent } from '@/lib/landingAnalytics';
import { useConfirm, useToast } from '@/components/common/feedback';

interface UseShareLinkReturn {
  shareLink: string | null;
  isGeneratingLink: boolean;
  isDeletingLink: boolean;
  isCopied: boolean;
  generateShareLink: (shareSlug: string) => Promise<void>;
  deleteShareLink: () => Promise<void>;
  copyShareLink: () => Promise<void>;
}

export function useShareLink(course: VideoCourse | null, options: { enabled?: boolean; onUpdated?: () => void | Promise<void> } = {}): UseShareLinkReturn {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const requestConfirmation = useConfirm();
  const toast = useToast();
  const shareLink = course?.share_slug
    ? `${window.location.origin}${addLocalePrefix(`/share/${course.share_slug}`, i18n.language as Locale)}`
    : null;
  const [copiedLink, setCopiedLink] = useState<{ url: string } | null>(null);

  const updating = useRef(false);
  const scope = JSON.stringify([course?.id ?? null, i18n.language]);
  const lifetime = useRef({ active: true, enabled: options.enabled !== false, scope });
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; lifetime.current.enabled = options.enabled !== false; });
  useLayoutEffect(() => {
    const owner = { active: true, enabled: latest.current.enabled !== false, scope }; lifetime.current = owner;
    return () => { owner.active = false; if (lifetime.current === owner) updating.current = false; };
  }, [scope]);
  const refresh = useCallback(async (owner: typeof lifetime.current) => {
    if (!owner.active || lifetime.current !== owner) return;
    try { await latest.current.onUpdated?.(); }
    catch { if (owner.active && owner.enabled && lifetime.current === owner) toast({ message: t('common.messages.connectionFailed'), variant: 'error' }); }
  }, [t, toast]);
  const shareMutation = useMutation({
    mutationFn: async ({ id, shareSlug }: { id: number; shareSlug: string | null }) => {
      if (shareSlug === null) {
        await appTrpcClient.courses.deleteShare.mutate({ id });
        return null;
      }
      const result = await appTrpcClient.courses.createShare.mutate({ id, shareSlug });
      return result.share_slug;
    },
    onSuccess: async (shareSlug, { id }) => {
      await queryClient.cancelQueries(trpc.courses.get.queryFilter({ id }));
      queryClient.setQueryData(trpc.courses.get.queryKey({ id }), (prev) =>
        prev ? { ...prev, share_slug: shareSlug } : prev);
    },
  });

  if (copiedLink && copiedLink.url !== shareLink) {
    setCopiedLink(null);
  }

  useEffect(() => {
    if (!copiedLink) return;
    const timer = window.setTimeout(() => setCopiedLink(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedLink]);

  const generateShareLink = useCallback(async (shareSlug: string) => {
    const owner = lifetime.current;
    const active = () => owner.active && owner.enabled && owner.scope === scope && lifetime.current === owner;
    if (!course || !active() || updating.current) return;
    updating.current = true;
    try {
      await shareMutation.mutateAsync({ id: course.id, shareSlug });
      if (owner.active && lifetime.current === owner) { trackLandingEvent('course_share_created'); await refresh(owner); }
    } catch (err) {
      if (active()) handleAsyncError(err, t('videos.courseDetail.generateShareError'), (message) => toast({ message, variant: 'error' }));
    } finally {
      if (owner.active && lifetime.current === owner) updating.current = false;
    }
  }, [course, shareMutation, t, toast, scope, refresh]);

  const deleteShareLink = useCallback(async () => {
    const owner = lifetime.current;
    const active = () => owner.active && owner.enabled && owner.scope === scope && lifetime.current === owner;
    if (!course || !active() || updating.current) return;
    updating.current = true;
    try {
      const confirmed = await requestConfirmation({
        title: t('confirmations.disableShareLink'),
        confirmLabel: t('common.actions.disable'),
        variant: 'danger',
      });
      if (!confirmed || !active()) return;
      await shareMutation.mutateAsync({ id: course.id, shareSlug: null });
      await refresh(owner);
    } catch (err) {
      if (active()) handleAsyncError(err, t('videos.courseDetail.disableShareError'), (message) => toast({ message, variant: 'error' }));
    } finally {
      if (owner.active && lifetime.current === owner) updating.current = false;
    }
  }, [requestConfirmation, course, shareMutation, t, toast, scope, refresh]);

  const copyShareLink = useCallback(async () => {
    const owner = lifetime.current;
    const active = () => owner.active && owner.enabled && owner.scope === scope && lifetime.current === owner;
    if (!shareLink || !active()) return;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareLink);
      } else {
        const previousFocus = document.activeElement instanceof HTMLElement
          ? document.activeElement : null;
        const textArea = document.createElement('textarea');
        textArea.value = shareLink;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        // Content outside a modal dialog is inert and cannot be selected for copying.
        (previousFocus?.closest('dialog[open]') ?? document.body).appendChild(textArea);
        try {
          textArea.focus({ preventScroll: true });
          textArea.select();
          if (!document.execCommand('copy')) {
            throw new Error('Copy command failed');
          }
        } finally {
          textArea.remove();
          previousFocus?.focus({ preventScroll: true });
        }
      }

      if (active()) setCopiedLink({ url: shareLink });
    } catch (err) {
      console.error('Failed to copy:', err);
      if (active()) toast({ message: t('common.messages.copyFailed'), variant: 'error' });
    }
  }, [shareLink, t, toast, scope]);

  return {
    shareLink,
    isGeneratingLink: shareMutation.isPending && shareMutation.variables.shareSlug !== null,
    isDeletingLink: shareMutation.isPending && shareMutation.variables.shareSlug === null,
    isCopied: copiedLink !== null && copiedLink.url === shareLink,
    generateShareLink,
    deleteShareLink,
    copyShareLink,
  };
}
