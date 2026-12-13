import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import VideoDetailPage from '@/pages/VideoDetailPage';
import VideoCourseDetailPage from '@/pages/VideoCourseDetailPage';
import { regularUser } from '@fixtures/auth';
import { trpcFailure } from '@test/trpc';

const route = vi.hoisted(() => ({ id: undefined as string | undefined }));
vi.mock('react-router', async importOriginal => ({
  ...await importOriginal<typeof import('react-router')>(),
  useParams: () => route,
}));

describe.each([
  { name: 'video', Page: VideoDetailPage, procedure: 'videos.get', path: '/videos', message: 'videoNotFound' },
  { name: 'course', Page: VideoCourseDetailPage, procedure: 'courses.get', path: '/videos/courses', message: 'courseNotFound' },
] as const)('$name route IDs', ({ Page, procedure, path, message }) => {
  const read = vi.fn();
  beforeEach(() => {
    read.mockReset().mockImplementation(() => trpcFailure('NOT_FOUND'));
    globalThis.__setTrpcHandler('account.me', () => regularUser);
    globalThis.__setTrpcHandler(procedure, read);
    globalThis.__setMockPathname(path);
  });

  it.each(['1suffix', '1.5', '-1', '0', '9007199254740993', '1e2', '0x10', undefined])(
    'shows not found for %s without querying another resource', async id => {
      route.id = id;
      render(<MemoryRouter><Page /></MemoryRouter>);
      await screen.findByText(`common.messages.${message}`);
      expect(read).not.toHaveBeenCalled();
    },
  );

  it.each(['0003', '9007199254740991'])('queries decimal ID %s without truncation', async id => {
    route.id = id;
    render(<MemoryRouter><Page /></MemoryRouter>);
    await waitFor(() => expect(read).toHaveBeenCalledExactlyOnceWith({ id: Number(id) }));
  });
});
