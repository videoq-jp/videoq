import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { trpcMock } from '@test/trpc';
import { PublicCourseModeration } from '@/components/admin/PublicCourseModeration';

const report = {
  id: 5, course_id: 1, slug: 'intro-ai', course_status: 'published', kind: 'copyright' as const, details: 'Copied lecture', reporter_email: 'owner@example.test',
  rights_holder: true, status: 'inquiry_sent' as const, created_at: '2026-12-19T00:00:00.000Z', inquiry_sent_at: '2026-12-19T00:00:00.000Z',
  inquiry_deadline: '2026-12-26T00:00:00.000Z', resolved_at: null, resolution_note: '',
};

it('lists notices with the inquiry deadline and records operator steps (#2179)', async () => {
  globalThis.__setTrpcHandler('admin.publicCourseReports', () => [report]);
  globalThis.__setTrpcHandler('admin.channelOptOuts', () => [{ channel_id: 'UC' + 'a'.repeat(22), requested_at: '2026-12-19T00:00:00.000Z', verified: false, verified_at: null, contact_email: 'c@example.test', note: '' }]);
  const act = trpcMock('admin.actOnPublicCourseReport').mockResolvedValue({ ...report, status: 'removed' });
  globalThis.__setTrpcHandler('admin.actOnPublicCourseReport', act);
  const verify = trpcMock('admin.verifyChannelOptOut').mockResolvedValue({ unpublished: 1 });
  globalThis.__setTrpcHandler('admin.verifyChannelOptOut', verify);
  render(<PublicCourseModeration />);
  expect(await screen.findByText('Copied lecture')).toBeInTheDocument();
  expect(screen.getByText(/admin\.publicCourses\.deadline/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'admin.publicCourses.actions.remove' }));
  await waitFor(() => expect(act).toHaveBeenCalledWith({ id: 5, action: 'remove', note: '' }));
  fireEvent.click(await screen.findByRole('button', { name: 'admin.publicCourses.verify' }));
  await waitFor(() => expect(verify).toHaveBeenCalledWith({ channelId: 'UC' + 'a'.repeat(22), verified: true }));
});

it('shows the rollout numbers (#2181)', async () => {
  globalThis.__setTrpcHandler('admin.publicCourseReports', () => []);
  globalThis.__setTrpcHandler('admin.channelOptOuts', () => []);
  globalThis.__setTrpcHandler('admin.publicCourseMetrics', () => ({
    stage: 'allowlist' as const, indexing: false, since: '2026-11-19T00:00:00.000Z',
    courses: { published: 4, owner_unpublished: 1, suspended: 0, owner_verified: 3, third_party: 1, indexable: 0 },
    publishers: 6, answers: { started: 120, completed: 118 }, imports: { plan: 40, public: 12 },
    reports: { unresolved: 0, received: 2 }, opt_outs: { verified: 1, pending: 0 },
  }));
  render(<PublicCourseModeration />);
  expect(await screen.findByText('admin.publicCourses.metrics.title')).toBeInTheDocument();
  expect(screen.getByText('admin.publicCourses.metrics.answers').nextSibling).toHaveTextContent('118');
  expect(screen.getByText(/allowlist/)).toBeInTheDocument();
});
