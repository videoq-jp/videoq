import { trpcMock } from '@test/trpc'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Video } from '@/lib/api';
import YoutubeRecoveryContent from './YoutubeRecoveryContent';

const video: Video = { id: 8, title: 'Lecture', description: '', uploaded_at: '2026-12-05', file: null,
  source_type: 'youtube', status: 'error', error_message: 'YOUTUBE_PROVIDER_UNAVAILABLE',
  youtube_recovery: { automatic_retry_pending: false, automatic_attempts: 5, manual_attempts_remaining: 4, manual_retry_available_at: null } };
afterEach(() => vi.useRealTimers());

it('distinguishes an automatic retry from stopped recovery and explains additional cost', () => {
  const { rerender } = render(<YoutubeRecoveryContent video={{ ...video, youtube_recovery: { ...video.youtube_recovery!, automatic_retry_pending: true } }} />);
  expect(screen.getByText('youtubeRecovery:automaticPending')).toBeInTheDocument();
  expect(screen.getByText('youtubeRecovery:limits')).toBeInTheDocument();
  rerender(<YoutubeRecoveryContent video={video} />);
  expect(screen.getByText('youtubeRecovery:automaticStopped')).toBeInTheDocument();
});
it('blocks manual retry during cooldown and enables it when the interval expires', async () => {
  vi.useFakeTimers();
  const retry = trpcMock('videos.retryYoutube');
  globalThis.__setTrpcHandler('videos.retryYoutube', retry);
  render(<YoutubeRecoveryContent video={{ ...video, youtube_recovery: { ...video.youtube_recovery!, manual_retry_available_at: Date.now() + 2000 } }} />);
  const button = screen.getByRole('button', { name: 'youtubeRecovery:retry' });
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(retry).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(button).toBeEnabled();
});
it('keeps the retry action after admission failure', async () => {
  globalThis.__setTrpcHandler('videos.retryYoutube', async () => { throw new Error('Admission rejected'); });
  render(<YoutubeRecoveryContent video={video} />);
  fireEvent.click(screen.getByRole('button', { name: 'youtubeRecovery:retry' }));
  expect(await screen.findByText('youtubeRecovery:retryFailed')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'youtubeRecovery:retry' })).toBeEnabled();
});
it('announces acceptance separately from processing success', async () => {
  const retry = trpcMock('videos.retryYoutube').mockResolvedValue({ ...video, status: 'pending', error_message: '' });
  globalThis.__setTrpcHandler('videos.retryYoutube', retry);
  render(<YoutubeRecoveryContent video={video} />);
  fireEvent.click(screen.getByRole('button', { name: 'youtubeRecovery:retry' }));
  await waitFor(() => expect(retry).toHaveBeenCalledWith({ id: 8 }));
  expect(await screen.findByText('youtubeRecovery:accepted')).toBeInTheDocument();
});
it('explains environment restrictions without offering an unavailable action', () => {
  render(<YoutubeRecoveryContent video={{ ...video, error_message: 'YOUTUBE_DISABLED' }} />);
  expect(screen.getByText('youtubeRecovery:disabled')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'youtubeRecovery:retry' })).not.toBeInTheDocument();
});
it('tells users that key and quota failures are VideoQ\'s to fix under operator funding (#2174)', async () => {
  globalThis.__setTrpcHandler('account.youtubeImportStatus', () => ({ funding: 'operator', used: 1, limit: 5, period_start: '2026-12-01T00:00:00.000Z' }));
  render(<YoutubeRecoveryContent video={{ ...video, error_message: 'YOUTUBE_KEY_MISSING' }} />);
  expect(await screen.findByText('youtubeRecovery:operatorUnavailable')).toBeInTheDocument();
  expect(screen.getByText('youtubeRecovery:limitsOperator')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'youtubeRecovery:settings' })).not.toBeInTheDocument();
});
it('keeps asking for the personal key under user funding', async () => {
  globalThis.__setTrpcHandler('account.youtubeImportStatus', () => ({ funding: 'user' }));
  render(<YoutubeRecoveryContent video={{ ...video, error_message: 'YOUTUBE_KEY_MISSING' }} />);
  expect(await screen.findByRole('link', { name: 'youtubeRecovery:settings' })).toBeInTheDocument();
  expect(screen.getByText('youtubeRecovery:missingKey')).toBeInTheDocument();
});
