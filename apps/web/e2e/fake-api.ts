import type { Page, Route } from '@playwright/test';

// In-memory stand-in for the VideoQ API. It speaks the same wire formats as the
// real server (Better Auth JSON, tRPC batch, multipart upload, SSE chat) so the
// browser runs the production client code unchanged.

const now = '2026-12-01T00:00:00.000Z';
export const user = { id: 'e2e-user', username: 'e2e-user', email: 'e2e@example.test', is_admin: false,
  video_count: 0, max_video_upload_size_mb: 100, plan_code: 'free' };

export interface FakeApi {
  readonly unknownProcedures: string[];
  readonly uploads: Array<{ title: string }>;
  readonly questions: string[];
  readonly magicLinks: Array<{ email: string; url: string }>;
}

export async function installFakeApi(page: Page): Promise<FakeApi> {
  let signedIn = false;
  const videos: Array<Record<string, unknown>> = [];
  const state: FakeApi = { unknownProcedures: [], uploads: [], questions: [], magicLinks: [] };

  const session = () => ({
    user: { id: user.id, name: user.username, username: user.username, displayUsername: user.username, email: user.email,
      emailVerified: true, image: null, createdAt: now, updatedAt: now },
    session: { id: 'e2e-session', userId: user.id, token: 'e2e-only', expiresAt: '2099-01-01T00:00:00.000Z',
      createdAt: now, updatedAt: now, ipAddress: null, userAgent: null },
  });
  const video = (id: number, title: string) => ({ id, title, description: '', uploaded_at: now, status: 'completed',
    source_type: 'uploaded', file: null, youtube_url: null, tags: [], duration_seconds: 60, error_message: null,
    transcript: null, external_id: null, thumbnail_url: null });
  const course = () => ({ id: 1, name: 'E2E 講座', description: '', display_order: 0, created_at: now,
    video_count: videos.length, access_role: 'owner', videos: videos.map((item, order) => ({ ...item, order })) });
  const page0 = <T,>(data: T[]) => ({ data, meta: { total: data.length, limit: 24, offset: 0 } });

  const procedures: Record<string, (input: unknown) => unknown> = {
    'account.me': () => ({ ...user, video_count: videos.length }),
    'account.usage': () => null,
    'videos.list': () => page0(videos),
    'videos.get': input => videos.find(item => item.id === (input as { id?: number } | undefined)?.id) ?? videos[0],
    'videos.statusCounts': () => ({ total: videos.length, completed: videos.length, pending: 0, processing: 0,
      indexing: 0, error: 0, uploading: 0 }),
    'tags.list': () => page0([]),
    // One course that always contains every uploaded video, so the scenario can chat about the upload.
    'courses.list': () => page0([course()]),
    'courses.get': () => course(),
    'courseMemberships.participants': () => [],
    'chat.conversations': () => ({ items: [], hasMore: false }),
    'chat.history': () => [],
  };

  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  await page.route('**/api/auth/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/get-session')) return json(route, signedIn ? session() : null);
    if (path.endsWith('/sign-in/magic-link')) {
      // The real server e-mails a one-time link; the fake hands it to the test instead.
      const body = route.request().postDataJSON() as { email?: string; callbackURL?: string };
      state.magicLinks.push({ email: body.email ?? '', url: `/api/auth/magic-link/verify?token=e2e-token&callbackURL=${encodeURIComponent(body.callbackURL ?? '/')}` });
      return json(route, { status: true });
    }
    if (path.endsWith('/magic-link/verify')) {
      const url = new URL(route.request().url());
      if (url.searchParams.get('token') !== 'e2e-token') return route.fulfill({ status: 302, headers: { location: '/login?error=INVALID_TOKEN' } });
      signedIn = true;
      return route.fulfill({ status: 302, headers: { location: url.searchParams.get('callbackURL') ?? '/' } });
    }
    if (path.endsWith('/sign-out')) { signedIn = false; return json(route, { success: true }); }
    return json(route, null);
  });

  await page.route('**/api/trpc/**', async route => {
    const url = new URL(route.request().url());
    const names = decodeURIComponent(url.pathname.split('/api/trpc/')[1]).split(',');
    const batched = url.searchParams.get('batch') === '1';
    const raw: unknown = route.request().method() === 'GET' ? JSON.parse(url.searchParams.get('input') ?? 'null') : route.request().postDataJSON();
    const results = names.map((name, index) => {
      const input = batched ? (raw as Record<string, unknown> | null)?.[index] : raw;
      const handler = procedures[name];
      if (!signedIn) return { error: { message: 'Unauthorized', code: -32001, data: { code: 'UNAUTHORIZED', httpStatus: 401, path: name } } };
      if (!handler) {
        state.unknownProcedures.push(name);
        return { error: { message: `e2e fake API has no ${name}`, code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: name } } };
      }
      return { result: { data: handler(input) } };
    });
    const status = results.every(result => 'result' in result) ? 200 : signedIn ? 207 : 401;
    return json(route, batched ? results : results[0], status);
  });

  await page.route('**/api/videos', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    // Multipart text fields are UTF-8; the video bytes after them are ignored.
    const body = route.request().postDataBuffer()?.toString('utf8') ?? '';
    const title = /name="title"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? '';
    state.uploads.push({ title });
    const created = video(videos.length + 1, title);
    videos.unshift(created);
    return json(route, created, 201);
  });

  await page.route('**/api/chat/messages/stream**', async route => {
    const body = route.request().postDataJSON() as { messages: Array<{ content: string }> };
    state.questions.push(body.messages.at(-1)?.content ?? '');
    const events = [
      { type: 'text_delta', segmentIndex: 0, text: 'シナリオテストの回答です。' },
      { type: 'done', chat_log_id: 1, feedback: null },
    ];
    return route.fulfill({ status: 200, contentType: 'text/event-stream',
      body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('') });
  });

  // Anything else under /api is unexpected: fail loudly instead of reaching a real server.
  await page.route(url => url.pathname.startsWith('/api/') && !/\/api\/(auth|trpc|videos$|chat\/messages\/stream)/.test(url.pathname),
    route => { state.unknownProcedures.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`); return json(route, { error: 'not mocked' }, 404); });

  return state;
}
