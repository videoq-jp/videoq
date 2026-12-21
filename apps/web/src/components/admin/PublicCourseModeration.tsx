import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { ErrorText } from '@/components/ui/error-text';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import { SupportText } from '@/components/ui/support-text';
import { features } from '@/lib/deployment';
import { trpc } from '@/lib/trpc';

const ACTIONS = ['suspend', 'inquiry_sent', 'remove', 'keep', 'reject'] as const;

/** Operator handling of public course notices and channel opt-outs (#2179). */
export function PublicCourseModeration() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const metrics = useQuery({ ...trpc.admin.publicCourseMetrics.queryOptions({ days: 30 }), enabled: features.youtube });
  const reports = useQuery({ ...trpc.admin.publicCourseReports.queryOptions({ status: 'unresolved' }), enabled: features.youtube });
  const optOuts = useQuery({ ...trpc.admin.channelOptOuts.queryOptions(), enabled: features.youtube });
  const act = useMutation(trpc.admin.actOnPublicCourseReport.mutationOptions({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.admin.publicCourseReports.queryKey({ status: 'unresolved' }) }),
  }));
  const verify = useMutation(trpc.admin.verifyChannelOptOut.mutationOptions({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trpc.admin.channelOptOuts.queryKey() }),
  }));
  if (!features.youtube) return null;
  const date = (value: string | null) => value ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const label = (key: string) => t(`admin.publicCourses.${key}`);

  return (
    <section aria-labelledby="public-course-moderation" className="space-y-6">
      <Heading size="32" className="text-std-24B-150 md:text-std-32B-150">
        <HeadingTitle id="public-course-moderation" level="h2">{label('title')}</HeadingTitle>
      </Heading>
      {metrics.data && (
        <div className="space-y-2">
          <h3 className="text-std-20B-150">{label('metrics.title')}</h3>
          <p>{label('metrics.stage')}: {metrics.data.stage} · {label('metrics.indexing')}: {metrics.data.indexing ? 'on' : 'off'}</p>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
            {([
              ['published', metrics.data.courses.published],
              ['ownerVerified', metrics.data.courses.owner_verified],
              ['thirdParty', metrics.data.courses.third_party],
              ['indexable', metrics.data.courses.indexable],
              ['unpublished', metrics.data.courses.owner_unpublished],
              ['suspended', metrics.data.courses.suspended],
              ['publishers', metrics.data.publishers],
              ['answers', metrics.data.answers.completed],
              ['importsPlan', metrics.data.imports.plan],
              ['importsPublic', metrics.data.imports.public],
              ['reportsReceived', metrics.data.reports.received],
              ['optOutsVerified', metrics.data.opt_outs.verified],
            ] as const).map(([key, value]) => (
              <div key={key} className="flex justify-between gap-3 border-b border-solid-gray-200 py-1">
                <dt>{label(`metrics.${key}`)}</dt><dd className="font-mono">{value}</dd>
              </div>
            ))}
          </dl>
          <SupportText>{label('metrics.window')}</SupportText>
        </div>
      )}
      <div className="space-y-3">
        <h3 className="text-std-20B-150">{label('reports')}</h3>
        {reports.isError && <ErrorText>{label('loadFailed')}</ErrorText>}
        {reports.data?.length === 0 && <p>{label('noReports')}</p>}
        <ul className="space-y-4">
          {reports.data?.map(report => (
            <li key={report.id} className="space-y-2 rounded-8 border border-solid-gray-420 p-4">
              <p className="text-std-17B-170">/c/{report.slug} · {t(`publicCourse.report.kinds.${report.kind}`)} · {label(`statuses.${report.status}`)}{report.course_status ? ` (${report.course_status})` : ''}</p>
              {report.rights_holder && <p>{label('rightsHolder')}</p>}
              <p className="whitespace-pre-wrap break-words">{report.details}</p>
              <p className="text-std-16N-170 text-solid-gray-700">{label('email')}: {report.reporter_email} · {date(report.created_at)}</p>
              {report.inquiry_deadline && <p>{label('deadline')}: {date(report.inquiry_deadline)}</p>}
              <div className="flex flex-wrap gap-2">
                {ACTIONS.map(action => (
                  <Button key={action} type="button" size="sm" variant={action === 'suspend' || action === 'remove' ? 'outline' : 'text'}
                    disabled={act.isPending} onClick={() => act.mutate({ id: report.id, action, note: '' })}>
                    {label(`actions.${action}`)}
                  </Button>
                ))}
              </div>
            </li>
          ))}
        </ul>
        {act.isError && <ErrorText>{label('actionFailed')}</ErrorText>}
      </div>
      <div className="space-y-3">
        <h3 className="text-std-20B-150">{label('optOuts')}</h3>
        {optOuts.isError && <ErrorText>{label('loadFailed')}</ErrorText>}
        {optOuts.data?.length === 0 && <p>{label('noOptOuts')}</p>}
        <ul className="space-y-3">
          {optOuts.data?.map(optOut => (
            <li key={optOut.channel_id} className="flex flex-wrap items-center gap-3 rounded-8 border border-solid-gray-420 p-4">
              <span className="font-mono">{optOut.channel_id}</span>
              <span>{optOut.verified ? label('verified') : label('unverified')}</span>
              <span className="text-solid-gray-700">{optOut.contact_email} · {date(optOut.requested_at)}</span>
              {optOut.note && <span className="w-full whitespace-pre-wrap break-words">{optOut.note}</span>}
              <Button type="button" size="sm" variant="outline" disabled={verify.isPending}
                onClick={() => verify.mutate({ channelId: optOut.channel_id, verified: !optOut.verified })}>
                {optOut.verified ? label('unverify') : label('verify')}
              </Button>
            </li>
          ))}
        </ul>
        {verify.isError && <ErrorText>{label('actionFailed')}</ErrorText>}
      </div>
    </section>
  );
}
