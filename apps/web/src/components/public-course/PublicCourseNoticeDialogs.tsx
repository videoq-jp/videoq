import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SupportText } from '@/components/ui/support-text';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { MessageAlert } from '@/components/common/MessageAlert';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogHeading, DialogScrollArea, useDialog } from '@/components/ui/dialog';
import { usePublicCourseNotices } from '@/hooks/usePublicCourse';
import { getApiError } from '@/lib/api-error';

type Kind = 'copyright' | 'privacy' | 'other';

function NoticeDialog({ open, onOpenChange, title, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; children: React.ReactNode }) {
  const dialog = useDialog({ open, onOpenChange: (value) => { if (!value) dialog.dialogProps.ref.current?.close(); onOpenChange(value); } });
  return (
    <Dialog {...dialog.dialogProps} scroll="inner" width="min(40rem, 92vw)">
      <DialogContent>
        <DialogHeader><DialogHeading {...dialog.headingProps}>{title}</DialogHeading></DialogHeader>
        <DialogScrollArea><DialogBody>{children}</DialogBody></DialogScrollArea>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Contact points shown on every public course (#2179): notices about the course (including
 * rights holders' requests) and channel owners' opt-out requests. Copyright Act Enforcement
 * Regulations art. 4-5(ii) asks the operator to show where to send inquiries.
 */
export function PublicCourseNoticeLinks({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const { report, optOut } = usePublicCourseNotices();
  const [reportOpen, setReportOpen] = useState(false);
  const [optOutOpen, setOptOutOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('copyright');
  const [details, setDetails] = useState('');
  const [email, setEmail] = useState('');
  const [rightsHolder, setRightsHolder] = useState(false);
  const [channel, setChannel] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [note, setNote] = useState('');

  const submitReport = (event: FormEvent) => {
    event.preventDefault();
    if (report.isPending) return;
    report.mutate({ slug, kind, details, reporterEmail: email, rightsHolder });
  };
  const submitOptOut = (event: FormEvent) => {
    event.preventDefault();
    if (optOut.isPending) return;
    optOut.mutate({ channel, contactEmail, note });
  };

  return (
    <>
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        <button type="button" className="underline" onClick={() => setReportOpen(true)}>{t('publicCourse.report.open')}</button>
        <button type="button" className="underline" onClick={() => setOptOutOpen(true)}>{t('publicCourse.optOut.open')}</button>
      </p>
      {reportOpen && (
        <NoticeDialog open={reportOpen} onOpenChange={setReportOpen} title={t('publicCourse.report.title')}>
          {report.isSuccess ? <MessageAlert type="success" message={t('publicCourse.report.sent')} /> : (
            <form className="space-y-4" onSubmit={submitReport}>
              <p className="text-std-16N-170 text-solid-gray-700">{t('publicCourse.report.intro')}</p>
              <fieldset className="space-y-2">
                <legend className="text-std-17B-170">{t('publicCourse.report.kindLabel')}</legend>
                {(['copyright', 'privacy', 'other'] as const).map(value => (
                  <label key={value} className="flex items-center gap-2">
                    <input type="radio" name="public-course-report-kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
                    {t(`publicCourse.report.kinds.${value}`)}
                  </label>
                ))}
              </fieldset>
              <div className="flex flex-col gap-2">
                <Label htmlFor="public-course-report-details">{t('publicCourse.report.detailsLabel')}</Label>
                <Textarea id="public-course-report-details" required minLength={10} maxLength={4000} value={details} onChange={(event) => setDetails(event.target.value)} />
                <SupportText>{t('publicCourse.report.detailsHelp')}</SupportText>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="public-course-report-email">{t('publicCourse.report.emailLabel')}</Label>
                <Input id="public-course-report-email" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                <SupportText>{t('publicCourse.report.emailHelp')}</SupportText>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={rightsHolder} onChange={(event) => setRightsHolder(event.target.checked)} />
                {t('publicCourse.report.rightsHolder')}
              </label>
              {report.isError && <ErrorMessage message={getApiError(report.error)?.message ?? t('publicCourse.report.failed')} />}
              <Button type="submit" disabled={report.isPending || details.trim().length < 10 || !email} aria-busy={report.isPending}>{t('publicCourse.report.submit')}</Button>
            </form>
          )}
        </NoticeDialog>
      )}
      {optOutOpen && (
        <NoticeDialog open={optOutOpen} onOpenChange={setOptOutOpen} title={t('publicCourse.optOut.title')}>
          {optOut.isSuccess ? <MessageAlert type="success" message={t('publicCourse.optOut.sent')} /> : (
            <form className="space-y-4" onSubmit={submitOptOut}>
              <p className="text-std-16N-170 text-solid-gray-700">{t('publicCourse.optOut.intro')}</p>
              <div className="flex flex-col gap-2">
                <Label htmlFor="public-course-opt-out-channel">{t('publicCourse.optOut.channelLabel')}</Label>
                <Input id="public-course-opt-out-channel" type="text" required value={channel} onChange={(event) => setChannel(event.target.value)} />
                <SupportText>{t('publicCourse.optOut.channelHelp')}</SupportText>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="public-course-opt-out-email">{t('publicCourse.optOut.emailLabel')}</Label>
                <Input id="public-course-opt-out-email" type="email" required autoComplete="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="public-course-opt-out-note">{t('publicCourse.optOut.noteLabel')}</Label>
                <Textarea id="public-course-opt-out-note" maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
              </div>
              {optOut.isError && <ErrorMessage message={getApiError(optOut.error)?.message ?? t('publicCourse.optOut.failed')} />}
              <Button type="submit" disabled={optOut.isPending || !channel.trim() || !contactEmail} aria-busy={optOut.isPending}>{t('publicCourse.optOut.submit')}</Button>
            </form>
          )}
        </NoticeDialog>
      )}
    </>
  );
}
