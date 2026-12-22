/**
 * Contract-typed builders for unit tests. Shared samples live in .storybook/fixtures
 * (imported as @fixtures/*) so stories and unit tests describe the same data.
 */
import { regularUser } from '@fixtures/auth';
import type { TrpcOutput } from './trpc';

type Course = TrpcOutput<'courses.get'>;
type CourseListItem = TrpcOutput<'courses.list'>['data'][number];
type Video = TrpcOutput<'videos.get'>;
type CourseVideo = NonNullable<Course['videos']>[number];
type ChatHistoryItem = TrpcOutput<'chat.history'>['data'][number];

const createdAt = '2026-09-01T00:00:00Z';

export function page<T>(data: T[], meta: Partial<{ total: number; limit: number; offset: number }> = {}) {
  return { data, meta: { total: data.length, limit: 24, offset: 0, ...meta } };
}

export function userFixture(overrides: Partial<TrpcOutput<'account.me'>> = {}): TrpcOutput<'account.me'> {
  return { ...regularUser, id: '1', username: 'testuser', email: 'test@example.com', ...overrides };
}

export function courseListItemFixture(overrides: Partial<CourseListItem> = {}): CourseListItem {
  return {
    id: 1, name: 'Course', description: '', display_order: 0, created_at: createdAt,
    video_count: 0, access_role: 'owner', ...overrides,
  };
}

export function courseFixture(overrides: Partial<Course> = {}): Course {
  return {
    id: 1, name: 'Course', description: '', display_order: 0, created_at: createdAt,
    video_count: overrides.videos?.length ?? 0, ...overrides,
  };
}

export function videoFixture(overrides: Partial<Video> = {}): Video {
  return {
    id: 1, title: 'Video', description: '', file: null, source_type: 'uploaded',
    uploaded_at: createdAt, status: 'completed', ...overrides,
  };
}

export function courseVideoFixture(overrides: Partial<CourseVideo> = {}): CourseVideo {
  return {
    id: 1, title: 'Video', description: '', file: null, source_type: 'uploaded',
    uploaded_at: createdAt, status: 'completed', order: 0, ...overrides,
  };
}

export function chatHistoryItemFixture(overrides: Partial<ChatHistoryItem> = {}): ChatHistoryItem {
  return {
    id: 1, course: 1, asked_by: null, question: 'Question',
    answer: { segments: [{ text: 'Answer', sourceIds: [] }], sources: [] },
    is_shared_origin: false, feedback: null, created_at: createdAt, ...overrides,
  };
}
