import { TRPCError } from '@trpc/server';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { trpcMock } from '@test/trpc';
import { PublicCourseDialog } from '@/components/video/course-detail/PublicCourseDialog';

const draft = { stage: 'allowlist' as const, public: null, failures: [] };
const publishedState = {
  stage: 'allowlist' as const, failures: [],
  public: { slug: 'intro-ai', status: 'published' as const, tier: 'third_party' as const, indexable: false, published_at: '2026-12-19T00:00:00.000Z', status_reason: '' },
};

it('publishes with the entered slug and shows the public URL', async () => {
  globalThis.__setTrpcHandler('publicCourses.status', () => draft);
  const publish = trpcMock('publicCourses.publish').mockResolvedValue(publishedState);
  globalThis.__setTrpcHandler('publicCourses.publish', publish);
  render(<PublicCourseDialog courseId={7} isOpen onOpenChange={() => {}} />);
  fireEvent.change(await screen.findByLabelText('videos.publicCourse.slugLabel'), { target: { value: 'intro-ai' } });
  fireEvent.click(screen.getByRole('button', { name: 'videos.publicCourse.publish' }));
  await waitFor(() => expect(publish).toHaveBeenCalledWith({ courseId: 7, slug: 'intro-ai' }));
  expect(await screen.findByText(/\/c\/intro-ai$/)).toBeInTheDocument();
  expect(screen.getByText('videos.publicCourse.tierThirdParty')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'videos.publicCourse.unpublish' })).toBeInTheDocument();
});

it('lists the conditions the course does not meet', async () => {
  globalThis.__setTrpcHandler('publicCourses.status', () => ({
    ...draft, failures: [{ code: 'PUBLISHER_NOT_ALLOWED' as const }, { code: 'NOT_YOUTUBE' as const, video_ids: [3, 4] }],
  }));
  render(<PublicCourseDialog courseId={7} isOpen onOpenChange={() => {}} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('videos.publicCourse.failures.PUBLISHER_NOT_ALLOWED');
  expect(screen.getByRole('alert')).toHaveTextContent('videos.publicCourse.failures.NOT_YOUTUBE');
});

it('hides publishing controls for a suspended course', async () => {
  globalThis.__setTrpcHandler('publicCourses.status', () => ({ ...publishedState, public: { ...publishedState.public, status: 'suspended' as const } }));
  render(<PublicCourseDialog courseId={7} isOpen onOpenChange={() => {}} />);
  expect(await screen.findByText('videos.publicCourse.suspended')).toBeInTheDocument();
  expect(screen.queryByLabelText('videos.publicCourse.slugLabel')).not.toBeInTheDocument();
});

it('shows a conflict message from the server', async () => {
  globalThis.__setTrpcHandler('publicCourses.status', () => draft);
  globalThis.__setTrpcHandler('publicCourses.publish', async () => { throw new TRPCError({ code: 'CONFLICT', message: 'This public course URL is already in use' }); });
  render(<PublicCourseDialog courseId={7} isOpen onOpenChange={() => {}} />);
  fireEvent.change(await screen.findByLabelText('videos.publicCourse.slugLabel'), { target: { value: 'taken' } });
  fireEvent.click(screen.getByRole('button', { name: 'videos.publicCourse.publish' }));
  expect(await screen.findByText('This public course URL is already in use')).toBeInTheDocument();
});
