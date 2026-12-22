import { TRPCError } from '@trpc/server';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { trpcMock } from '@test/trpc';
import { PublicCourseNoticeLinks } from '@/components/public-course/PublicCourseNoticeDialogs';

it('sends a rights holder notice for the course (#2179)', async () => {
  const report = trpcMock('publicCourses.report').mockResolvedValue({ success: true });
  globalThis.__setTrpcHandler('publicCourses.report', report);
  render(<PublicCourseNoticeLinks slug="intro-ai" />);
  fireEvent.click(screen.getByRole('button', { name: 'publicCourse.report.open' }));
  fireEvent.change(await screen.findByLabelText('publicCourse.report.detailsLabel'), { target: { value: 'My lecture video was copied.' } });
  fireEvent.change(screen.getByLabelText('publicCourse.report.emailLabel'), { target: { value: 'owner@example.test' } });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'publicCourse.report.submit' }));
  await waitFor(() => expect(report).toHaveBeenCalledWith({ slug: 'intro-ai', kind: 'copyright', details: 'My lecture video was copied.', reporterEmail: 'owner@example.test', rightsHolder: true }));
  expect(await screen.findByText('publicCourse.report.sent')).toBeInTheDocument();
});

it('shows why a channel opt-out was refused', async () => {
  globalThis.__setTrpcHandler('publicCourses.requestChannelOptOut', async () => { throw new TRPCError({ code: 'BAD_REQUEST', message: 'Enter a channel ID (UC...) or a youtube.com/channel/ URL.' }); });
  render(<PublicCourseNoticeLinks slug="intro-ai" />);
  fireEvent.click(screen.getByRole('button', { name: 'publicCourse.optOut.open' }));
  fireEvent.change(await screen.findByLabelText('publicCourse.optOut.channelLabel'), { target: { value: '@handle' } });
  fireEvent.change(screen.getByLabelText('publicCourse.optOut.emailLabel'), { target: { value: 'c@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'publicCourse.optOut.submit' }));
  expect(await screen.findByText('Enter a channel ID (UC...) or a youtube.com/channel/ URL.')).toBeInTheDocument();
});
