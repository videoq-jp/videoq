import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { trpcMock } from '@test/trpc';
import { FeedbackProvider } from '@/components/common/FeedbackProvider';
import { YoutubeChannelsSection } from '@/components/auth/YoutubeChannelsSection';

const CHANNEL = 'UC' + 'a'.repeat(22);
const verified = { available: true, channels: [{ channel_id: CHANNEL, verified_at: '2026-12-19T00:00:00.000Z', expires_at: '2027-01-18T00:00:00.000Z', opted_out: false }] };

it('connects through Google and lists verified channels (#2176)', async () => {
  globalThis.__setTrpcHandler('account.youtubeChannels', () => verified);
  render(<FeedbackProvider><YoutubeChannelsSection result="connected" /></FeedbackProvider>);
  expect(await screen.findByText(CHANNEL)).toBeInTheDocument();
  expect(screen.getByText('settings.youtubeChannels.result.connected')).toBeInTheDocument();
  expect(screen.getByText(/settings.youtubeChannels.expiresAt/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'settings.youtubeChannels.connect' })).toHaveAttribute('href', '/api/youtube-channels/connect');
});

it('opts a channel out of public courses after confirmation', async () => {
  globalThis.__setTrpcHandler('account.youtubeChannels', () => verified);
  const optOut = trpcMock('account.optOutYoutubeChannel').mockResolvedValue({ unpublished: 2 });
  globalThis.__setTrpcHandler('account.optOutYoutubeChannel', optOut);
  render(<FeedbackProvider><YoutubeChannelsSection result={null} /></FeedbackProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'settings.youtubeChannels.optOut' }));
  const confirmation = await screen.findByRole('dialog', { name: 'settings.youtubeChannels.optOutConfirmTitle' });
  fireEvent.click(within(confirmation).getByRole('button', { name: 'settings.youtubeChannels.optOut' }));
  await waitFor(() => expect(optOut).toHaveBeenCalledWith({ channelId: CHANNEL }));
});

it('stays hidden when verification is unavailable and nothing is verified', async () => {
  const status = vi.fn(() => ({ available: false, channels: [] }));
  globalThis.__setTrpcHandler('account.youtubeChannels', status);
  const { container } = render(<FeedbackProvider><YoutubeChannelsSection result={null} /></FeedbackProvider>);
  await waitFor(() => expect(status).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
