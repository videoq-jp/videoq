import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SettingsUsage } from './SettingsUsage';
import { regularUser } from '../../../.storybook/fixtures/auth';

const statistics = { total: 216, completed: 200, pending: 2, processing: 3, indexing: 4, uploading: 5, error: 2 };
beforeEach(() => {
  globalThis.__setTrpcHandler('videos.statusCounts', () => statistics);
  globalThis.__setTrpcHandler('courses.list', () => ({ data: [], meta: { total: 30, limit: 1, offset: 0 } }));
});
function value(label: string) { return within(screen.getByText(label).parentElement!).getByRole('definition'); }

describe('SettingsUsage', () => {
  it('shows four account-wide usage counters and full counts without fetching videos', async () => {
    const list = vi.fn(); globalThis.__setTrpcHandler('videos.list', list);
    render(<SettingsUsage loading={false} user={{ ...regularUser, used_storage_bytes: 1024 ** 3, storage_limit_bytes: 2 * 1024 ** 3,
      used_upload_bytes: 3 * 1024 ** 3, monthly_upload_limit_bytes: null, used_processing_seconds: 61,
      processing_limit_seconds: 600, used_ai_answers: 8, ai_answers_limit: 20, is_over_quota: true }} />);
    await waitFor(() => expect(value('home.stats.totalVideos')).toHaveTextContent('216'));
    expect(value('home.stats.courses')).toHaveTextContent('30');
    expect(value('home.stats.processing')).toHaveTextContent('14');
    expect(value('quota.usage.storage')).toHaveTextContent('1.0quota.usage.gb/2.0quota.usage.gb');
    expect(value('quota.usage.monthlyUpload')).toHaveTextContent('3.0quota.usage.gb/quota.usage.unlimited');
    expect(value('quota.usage.transcription')).toHaveTextContent('2quota.usage.min/10quota.usage.min');
    expect(value('quota.usage.aiAnswers')).toHaveTextContent('8/20');
    expect(screen.getByText('quota.errors.overQuota')).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });
  it.each(['videos.statusCounts', 'courses.list'] as const)('shows a retriable %s error instead of a false zero count', async path => {
    const result = path === 'videos.statusCounts' ? statistics : { data: [], meta: { total: 30, limit: 1, offset: 0 } };
    let finish!: (value: typeof result) => void;
    const counts = vi.fn().mockRejectedValueOnce(new Error('unavailable')).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    globalThis.__setTrpcHandler(path, counts);
    render(<SettingsUsage loading={false} user={regularUser} />);
    expect(await screen.findByText('common.messages.connectionFailed')).toBeInTheDocument();
    expect(screen.queryByText('home.stats.totalVideos')).not.toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'settings.retry' });
    retry.focus();
    fireEvent.click(retry);
    const pending = await screen.findByRole('button', { name: 'common.messages.loading' });
    expect(pending).not.toBeDisabled();
    expect(pending).toHaveAttribute('aria-disabled', 'true');
    expect(pending).toHaveAccessibleDescription('common.labels.retryUnavailable');
    pending.focus();
    expect(pending).toHaveFocus();
    pending.click();
    expect(counts).toHaveBeenCalledTimes(2);
    expect(pending).toHaveAttribute('aria-busy', 'true');
    await act(async () => { finish(result); });
    await waitFor(() => expect(value('home.stats.totalVideos')).toHaveTextContent('216'));
    await waitFor(() => expect(screen.getByRole('region', { name: 'home.usage.title' })).toHaveFocus());
  });
  it('preserves focus outside the usage area when a retry succeeds', async () => {
    let finish!: (value: typeof statistics) => void;
    globalThis.__setTrpcHandler('videos.statusCounts', vi.fn().mockRejectedValueOnce(new Error('unavailable'))
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })));
    render(<><button>Outside</button><SettingsUsage loading={false} user={regularUser} /></>);
    fireEvent.click(await screen.findByRole('button', { name: 'settings.retry' }));
    await screen.findByRole('button', { name: 'common.messages.loading' });
    screen.getByRole('button', { name: 'Outside' }).focus();
    await act(async () => { finish(statistics); });
    await waitFor(() => expect(value('home.stats.totalVideos')).toHaveTextContent('216'));
    expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
  });
  it('waits for the account before requesting private usage aggregates', () => {
    const counts = vi.fn(); globalThis.__setTrpcHandler('videos.statusCounts', counts);
    render(<SettingsUsage loading user={null} />);
    expect(counts).not.toHaveBeenCalled();
    expect(value('quota.usage.storage')).not.toHaveTextContent('0.0');
  });
});
