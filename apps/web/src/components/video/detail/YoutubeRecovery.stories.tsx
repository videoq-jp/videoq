import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Video } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc';
import i18n from '@/i18n/config';
import { authFixtures } from '../../../../.storybook/fixtures/auth';
import { failure, pending, success, trpcHandler, trpcMutation, trpcQuery } from '../../../../.storybook/mocks/network';
import { YoutubeRecovery } from './YoutubeRecovery';

const video: Video = { id: 8, title: 'YouTube lecture', description: '', status: 'error', source_type: 'youtube', file: null,
  uploaded_at: '2026-12-04T00:00:00Z', transcript: '', tags: [], error_message: 'YOUTUBE_AUTH_FAILED' };
function Example() {
  const { data: current } = useQuery(trpc.videos.get.queryOptions({ id: 8 }));
  if (!current) return <p>Loading fixture…</p>;
  return current?.status === 'error' ? <YoutubeRecovery video={current} /> : <p role="status">{i18n.t('common.status.pending')}</p>;
}
const meta = {
  title: 'Video/YoutubeRecovery', component: YoutubeRecovery, args: { video },
  render: () => <Example />,
  parameters: { api: { auth: authFixtures.user } },
  beforeEach({ msw, parameters }) {
    let current = { ...video, error_message: parameters.reason ?? video.error_message, youtube_recovery: parameters.recovery };
    msw.use(trpcHandler([
      trpcQuery('videos.get', () => success(current)),
      trpcMutation('videos.retryYoutube', () => {
        if (parameters.result === 'pending') return pending();
        if (parameters.result === 'error') return failure('Temporary delivery failure');
        current = { ...current, status: 'pending', error_message: '' };
        return success(current);
      }),
    ]));
  },
} satisfies Meta<typeof YoutubeRecovery>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AuthenticationFailed: Story = {};
export const MissingKey: Story = { parameters: { reason: 'YOUTUBE_KEY_MISSING' } };
export const NoCaptions: Story = { parameters: { reason: 'YOUTUBE_CAPTIONS_UNAVAILABLE' } };
export const TemporaryFailure: Story = { parameters: { reason: 'YOUTUBE_PROVIDER_UNAVAILABLE' } };
export const RetryPending: Story = { parameters: { result: 'pending' } };
export const RetryFailed: Story = { parameters: { result: 'error' } };

const recovery = { automatic_retry_pending: false, automatic_attempts: 5, manual_attempts_remaining: 4, manual_retry_available_at: null };
export const AutomaticRetryPending: Story = { parameters: { reason: 'YOUTUBE_PROVIDER_UNAVAILABLE', recovery: { ...recovery, automatic_retry_pending: true, automatic_attempts: 2 } } };
export const AutomaticRetryStopped: Story = { parameters: { reason: 'YOUTUBE_PROVIDER_UNAVAILABLE', recovery } };
export const Cooldown: Story = { parameters: { recovery: { ...recovery, manual_retry_available_at: Date.now() + 60_000 } } };
export const DailyLimit: Story = { parameters: { recovery: { ...recovery, manual_attempts_remaining: 0, manual_retry_available_at: Date.now() + 86_400_000 } } };
export const ImportsDisabled: Story = { parameters: { reason: 'YOUTUBE_DISABLED', recovery } };
