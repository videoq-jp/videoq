import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';
import type { PublicCourseState as PublicState } from '@/lib/api-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SupportText } from '@/components/ui/support-text';
import { InlineSpinner } from '@/components/common/InlineSpinner';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { MessageAlert } from '@/components/common/MessageAlert';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogHeading, DialogScrollArea, useDialog } from '@/components/ui/dialog';
import { getApiError } from '@/lib/api-error';
import { usePublicCourse } from '@/hooks/usePublicCourse';
import { publicCourseUrl } from '@/lib/publicCourse';

type Failure = PublicState['failures'][number];

/** Errors from publish carry the failed conditions so the owner can fix them in one pass. */
function failuresFrom(error: unknown): Failure[] {
  const details = getApiError(error)?.details as { failures?: Failure[] } | undefined;
  return Array.isArray(details?.failures) ? details.failures : [];
}

/** Free public course at /c/{slug} (#2175), separate from the paid share link. */
export function PublicCourseDialog({ courseId, isOpen, onOpenChange }: { courseId: number; isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation();
  const { status, publish, unpublish } = usePublicCourse(courseId, isOpen);
  const [slug, setSlug] = useState<string | null>(null);
  const pending = publish.isPending || unpublish.isPending;
  const dialog = useDialog({
    open: isOpen,
    onOpenChange: (open) => { if (!open) dialog.dialogProps.ref.current?.close(); onOpenChange(open); },
    onRequestClose: (event) => { if (pending) event.preventDefault(); },
  });
  const state = status.data;
  const current = state?.public ?? null;
  const published = current?.status === 'published';
  const slugValue = slug ?? current?.slug ?? '';
  const failures = publish.isError ? failuresFrom(publish.error) : state?.failures ?? [];
  const failureText = (failure: Failure) => t(`videos.publicCourse.failures.${failure.code}`, { count: failure.video_ids?.length ?? 0 });

  return (
    <Dialog {...dialog.dialogProps} scroll="inner" width="min(42rem, 92vw)">
      <DialogContent>
        <DialogHeader>
          <DialogHeading {...dialog.headingProps}>{t('videos.publicCourse.title')}</DialogHeading>
        </DialogHeader>
        <DialogScrollArea>
          <DialogBody>
            <div className="space-y-6">
              <div className="space-y-2 text-std-17N-170 text-solid-gray-700">
                <p>{t('videos.publicCourse.intro')}</p>
                <ul className="list-disc space-y-1 pl-6">
                  <li>{t('videos.publicCourse.rules.youtubeOnly')}</li>
                  <li>{t('videos.publicCourse.rules.thirdParty')}</li>
                  <li>{t('videos.publicCourse.rules.questions')}</li>
                  <li>{t('videos.publicCourse.rules.limits')}</li>
                </ul>
              </div>
              {status.isPending && <InlineSpinner className="h-5 w-5" />}
              {status.isError && <ErrorMessage message={t('videos.publicCourse.loadFailed')} />}
              {current?.status === 'suspended' && <MessageAlert type="error" message={t('videos.publicCourse.suspended')} />}
              {current?.status === 'owner_unpublished' && current.status_reason && current.status_reason !== 'OWNER' && (
                <MessageAlert type="error" message={t('videos.publicCourse.autoUnpublished')} />
              )}
              {published && current && (
                <div className="space-y-2">
                  <Label id="public-course-url-label">{t('videos.publicCourse.urlLabel')}</Label>
                  <div aria-labelledby="public-course-url-label" className="break-all rounded-8 border border-solid-gray-420 bg-solid-gray-50 px-5 py-4 font-mono text-std-17N-170">
                    {publicCourseUrl(current.slug)}
                  </div>
                  <SupportText>{t(current.indexable ? 'videos.publicCourse.indexed' : 'videos.publicCourse.notIndexed')}</SupportText>
                  <SupportText>{t(current.tier === 'owner_verified' ? 'videos.publicCourse.tierOwner' : 'videos.publicCourse.tierThirdParty')}</SupportText>
                </div>
              )}
              {failures.length > 0 && (
                <div role="alert" className="space-y-2">
                  <p className="text-std-17B-170 text-error-1">{t('videos.publicCourse.failuresTitle')}</p>
                  <ul className="list-disc space-y-1 pl-6 text-std-17N-170 text-solid-gray-800">
                    {failures.map(failure => <li key={failure.code}>{failureText(failure)}</li>)}
                  </ul>
                </div>
              )}
              {state && current?.status !== 'suspended' && (
                <form className="flex flex-col gap-3" onSubmit={(event) => {
                  event.preventDefault();
                  if (!slugValue.trim() || pending) return;
                  publish.mutate({ courseId, slug: slugValue });
                }}>
                  <Label htmlFor="public-course-slug">{t('videos.publicCourse.slugLabel')}</Label>
                  <Input id="public-course-slug" type="text" blockSize="lg" value={slugValue} disabled={pending}
                    aria-describedby="public-course-slug-help" onChange={(event) => setSlug(event.target.value)} />
                  <SupportText id="public-course-slug-help">{t('videos.publicCourse.slugHelp')}</SupportText>
                  {publish.isError && failures.length === 0 && <ErrorMessage message={getApiError(publish.error)?.message ?? t('videos.publicCourse.publishFailed')} />}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button type="submit" variant="solid" size="md" disabled={pending || !slugValue.trim()} aria-busy={publish.isPending}>
                      {publish.isPending ? <InlineSpinner className="mr-1.5 h-4 w-4" /> : <Globe className="mr-1.5 h-4 w-4" aria-hidden="true" />}
                      {t(published ? 'videos.publicCourse.update' : 'videos.publicCourse.publish')}
                    </Button>
                    {published && (
                      <Button type="button" variant="text" size="md" className="text-error-1 hover:bg-red-50" disabled={pending}
                        aria-busy={unpublish.isPending} onClick={() => unpublish.mutate({ courseId })}>
                        {unpublish.isPending && <InlineSpinner className="mr-1.5 h-4 w-4" />}
                        {t('videos.publicCourse.unpublish')}
                      </Button>
                    )}
                  </div>
                  {unpublish.isError && <ErrorMessage message={t('videos.publicCourse.unpublishFailed')} />}
                </form>
              )}
            </div>
          </DialogBody>
        </DialogScrollArea>
      </DialogContent>
    </Dialog>
  );
}
