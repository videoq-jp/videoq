import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import { SupportText } from '@/components/ui/support-text';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { MessageAlert } from '@/components/common/MessageAlert';
import { useConfirm } from '@/components/common/feedback';
import { useYoutubeChannels } from '@/hooks/usePublicCourse';
import { useLocale } from '@/lib/i18n';

const RESULTS = ['connected', 'none', 'failed', 'unavailable'] as const;

/**
 * Verify YouTube channels you own (#2176): public courses made only of their videos can show
 * full transcripts and summaries, and an owner can keep a channel out of all public courses.
 */
export function YoutubeChannelsSection({ result }: { result: string | null }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const locale = useLocale();
  const { channels, remove, optOut } = useYoutubeChannels(true);
  const data = channels.data;
  if (!data?.available && !data?.channels.length) return null;
  const outcome = RESULTS.find(value => value === result);
  return (
    <section id="youtube-channels" aria-labelledby="youtube-channels-heading" className="scroll-mt-28 space-y-4">
      <Heading size="32" className="text-std-24B-150 md:text-std-32B-150">
        <HeadingTitle id="youtube-channels-heading" level="h2">{t('settings.youtubeChannels.title')}</HeadingTitle>
      </Heading>
      <p className="text-sm text-solid-gray-700">{t('settings.youtubeChannels.description')}</p>
      {outcome && <MessageAlert type={outcome === 'connected' ? 'success' : 'error'} message={t(`settings.youtubeChannels.result.${outcome}`)} />}
      {data.channels.length > 0 && (
        <ul className="space-y-3">
          {data.channels.map(channel => (
            <li key={channel.channel_id} className="flex flex-wrap items-center gap-3 rounded-8 border border-solid-gray-420 p-4">
              <a className="font-mono underline" href={`https://www.youtube.com/channel/${channel.channel_id}`} target="_blank" rel="noreferrer">{channel.channel_id}</a>
              <span className="text-sm text-solid-gray-700">{t('settings.youtubeChannels.expiresAt', { date: new Date(channel.expires_at).toLocaleDateString(locale) })}</span>
              {channel.opted_out && <span>{t('settings.youtubeChannels.optedOut')}</span>}
              <span className="flex flex-wrap gap-2">
                {!channel.opted_out && (
                  <Button type="button" size="sm" variant="outline" disabled={optOut.isPending}
                    onClick={() => void (async () => {
                      if (await confirm({ title: t('settings.youtubeChannels.optOutConfirmTitle'), description: t('settings.youtubeChannels.optOutConfirm'), confirmLabel: t('settings.youtubeChannels.optOut'), variant: 'danger' })) {
                        optOut.mutate({ channelId: channel.channel_id });
                      }
                    })()}>
                    {t('settings.youtubeChannels.optOut')}
                  </Button>
                )}
                <Button type="button" size="sm" variant="text" className="text-error-1" disabled={remove.isPending}
                  onClick={() => remove.mutate({ channelId: channel.channel_id })}>
                  {t('settings.youtubeChannels.remove')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {(remove.isError || optOut.isError) && <ErrorMessage message={t('settings.youtubeChannels.actionFailed')} />}
      {data.available && (
        <div className="space-y-2">
          <Button asChild variant="outline"><a href="/api/youtube-channels/connect">{t('settings.youtubeChannels.connect')}</a></Button>
          <SupportText>{t('settings.youtubeChannels.connectHelp')}</SupportText>
        </div>
      )}
    </section>
  );
}
