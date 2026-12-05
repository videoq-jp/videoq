// Synthetic API for a fully local workerd Service Binding. Never deployed.
import { fixtureProcedure, fixtureProfile, fixtureSession, fixtureVideo, fixturePage, fixtureCourse } from '../performance-fixtures.mjs';
const slow = { active: 0, finished: 0, cancelled: 0 };
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const cookie = request.headers.get('Cookie') ?? '';
    const libraryMode = cookie.match(/(?:^|;\s*)videoq\.fixture\.library=([^;]+)/)?.[1];
    const courseMode = cookie.match(/(?:^|;\s*)videoq\.fixture\.courses=([^;]+)/)?.[1];
    const member = /(?:^|;\s*)better-auth\.session_token=[^;]+/.test(cookie);
    const identity = cookie.includes('=admin') ? 'admin' : 'member';
    const updated = cookie.includes('videoq.fixture.revision=updated');
    if (url.pathname === '/api/__fixture/slow-status') return Response.json(slow);
    if (url.pathname === '/api/auth/get-session' && cookie.includes('videoq.fixture.delay=slow')) {
      slow.active++;
      console.log('fixture_slow_api_started');
      const outcome = await new Promise(resolve => {
        const finish = value => { clearTimeout(timer); request.signal.removeEventListener('abort', aborted); resolve(value); };
        const aborted = () => { finish('cancelled'); };
        const timer = setTimeout(() => { finish('finished'); }, 750);
        if (request.signal.aborted) aborted();
        else request.signal.addEventListener('abort', aborted, { once: true });
      });
      slow.active--; slow[outcome]++;
      console.log(`fixture_slow_api_${outcome}`);
      if (outcome === 'cancelled') return new Response(null, { status: 499 });
    }
    if (cookie.includes('=cancel')) return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(new Response(null, { status: 504 })), 5000);
      request.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        console.log('fixture_api_cancelled');
        resolve(new Response(null, { status: 499 }));
      }, { once: true });
      console.log('fixture_api_waiting');
    });
    if (cookie.includes('=unavailable')) return new Response(null, { status: 500 });
    if (url.pathname === '/api/auth/sign-out' && request.method === 'POST') {
      if (cookie.includes('=logout-failed')) return new Response(null, { status: 503 });
      return Response.json({ success: true }, { headers: { 'Set-Cookie': 'better-auth.session_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' } });
    }
    if (url.pathname === '/api/teaching/connections') return Response.json({ connections: [] });
    if (url.pathname === '/api/auth/get-session') return Response.json(member ? {
      ...fixtureSession,
      user: { ...fixtureSession.user, id: identity },
      session: { ...fixtureSession.session, userId: identity, expiresAt: cookie.includes('=expired') ? '2000-01-01T00:00:00Z' : '2099-01-01T00:00:00Z' },
    } : null);
    if (url.pathname.startsWith('/api/trpc/')) {
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      const inputs = request.method === 'POST' ? await request.json() : JSON.parse(url.searchParams.get('input') ?? '{}');
      return Response.json(names.map((name, index) => {
        if (name === 'courses.get' && cookie.includes('=selection-unavailable')) return { error: { message: 'private selection diagnostic', code: -32603, data: { httpStatus: 500 } } };
        if (name === 'courses.get' && cookie.includes('=selection-denied')) return { error: { message: 'private selection diagnostic', code: -32603, data: { httpStatus: 403 } } };
        if (name === 'courses.list' && cookie.includes('=course-unavailable')) return { error: { message: 'private course diagnostic', code: -32603, data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500, path: name } } };
        if (name === 'courses.list' && cookie.includes('videoq.fixture.courses=empty')) return { result: { data: fixturePage([], inputs[index]) } };
        if (name === 'courses.list' && cookie.includes('videoq.fixture.courses=multi')) return { result: { data: fixturePage(Array.from({ length: 50 }, (_, i) => ({ ...fixtureCourse, sharing_enabled: Boolean(fixtureCourse.share_slug), preview_video: { id: fixtureVideo.id, file: fixtureVideo.file, source_type: fixtureVideo.source_type, youtube_video_id: null }, id: i + 1, name: `Course ${i + 1}`, access_role: i < 30 ? 'owner' : 'member' })), inputs[index]) } };
        if (name === 'courses.list' && ['single', '30-long'].includes(courseMode)) {
          const courses = Array.from({ length: courseMode === 'single' ? 1 : 30 }, (_, i) => ({
            id: i + 1, name: `Course ${i + 1}: ${'線形代数と座標変換を具体的な計算例で理解する Long course title '.repeat(2)}`,
            description: 'LongCourseDescriptionWithoutSpacesForOverflowChecks'.repeat(3),
            created_at: fixtureCourse.created_at, display_order: i, video_count: i % 4,
            sharing_enabled: i % 3 === 0, access_role: i % 2 ? 'member' : 'owner',
            preview_video: i % 4 ? { id: fixtureVideo.id, file: fixtureVideo.file, source_type: fixtureVideo.source_type, youtube_video_id: null } : null,
          }));
          return { result: { data: fixturePage(courses, inputs[index]) } };
        }
        if (name === 'videos.list' && cookie.includes('=library-unavailable')) return { error: { message: 'private upstream list failure', code: -32603, data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: 500, path: name } } };
        if (['multi', 'empty', 'single', '216', '216-long'].includes(libraryMode)) {
          const input = inputs[index] ?? {};
          const count = libraryMode.startsWith('216') ? 216 : libraryMode === 'empty' ? 0 : libraryMode === 'single' ? 1 : 50;
          const tagCount = cookie.includes('videoq.fixture.tags=30') ? 30 : cookie.includes('videoq.fixture.tags=14') ? 14 : cookie.includes('videoq.fixture.tags=0') ? 0 : 2;
          const long = libraryMode.endsWith('-long');
          const tags = Array.from({ length: tagCount }, (_, i) => ({ id: i + 2,
            name: long ? `長いタグ名とLongSubjectNameの折り返し ${i + 1}` : i === 0 ? 'Science' : i === 1 ? 'Research' : `Subject ${i + 1}`,
            color: i % 2 ? 'green' : 'blue', video_count: i === 0 ? count : Math.floor(count / 2),
          }));
          const states = count === 216 ? ['completed', 'processing', 'error', 'pending'] : ['completed'];
          if (name === 'tags.list') return { result: { data: fixturePage(tags, input) } };
          if (name === 'videos.statusCounts') {
            const counts = { total: count, completed: 0, pending: 0, processing: 0, indexing: 0, error: 0, uploading: 0 };
            for (let i = 0; i < count; i++) counts[states[i % states.length]]++;
            return { result: { data: counts } };
          }
          if (name === 'videos.list') {
            let videos = Array.from({ length: count }, (_, index) => ({ ...fixtureVideo, id: index + 7,
              title: long ? `${index + 1}. ${'線形代数と座標変換を具体的な計算例から理解する LongLectureTitleWithoutSpaces '.repeat(2)}` : `${fixtureVideo.title} ${String(index + 1).padStart(2, '0')}`,
              status: states[index % states.length], tags: index % 2 ? tags : tags.slice(0, 1),
            }))
              .filter(video => !input.q || video.title.includes(input.q)).filter(video => !input.status || input.status.split(',').includes(video.status))
              .filter(video => !input.tags?.length || input.tags.every(id => video.tags.some(tag => tag.id === id)));
            if (input.ordering === 'uploaded_at_asc') videos = videos.reverse();
            return { result: { data: fixturePage(videos, input) } };
          }
        }
        if ((name === 'account.me' || name === 'billing.checkout') && cookie.includes('=denied')) return { error: { message: 'private authorization error', code: -32003, data: { code: 'FORBIDDEN', httpStatus: 403, path: name } } };
        if (name === 'account.me') return { result: { data: { ...fixtureProfile, id: identity, username: identity === 'admin' ? '管理者fixture' : updated ? '更新後ユーザー' : fixtureProfile.username, plan_code: cookie.includes('=subscriber') ? 'basic' : 'free', is_admin: identity === 'admin' } } };
        if (name === 'videos.statusCounts' && updated) return { result: { data: { ...fixtureProcedure(name, inputs[index] ?? {}, { origin: url.origin }), total: 2, completed: 2 } } };
        if (name === 'billing.plans') return { result: { data: fixtureProcedure(name, inputs[index] ?? {}, { origin: url.origin }).map(plan => ({ ...plan,
          lookup_key: plan.lookup_key?.replace('_month', '_monthly').replace('_year', '_yearly') ?? null,
          currency: inputs[index]?.locale === 'en' ? 'usd' : 'jpy',
          unit_amount: plan.code === 'free' ? 0 : (inputs[index]?.locale === 'en' ? (plan.code === 'basic' ? 1234 : 2876) : (plan.code === 'basic' ? 1620 : 4320)) * (plan.interval === 'year' ? 10 : 1),
        })) } };
        if (name === 'billing.checkout' || name === 'billing.portal') return { result: { data: { url: name === 'billing.checkout' ? 'https://checkout.stripe.com/c/pay/test-fixture' : 'https://billing.stripe.com/p/session/test-fixture' } } };
        if (name === 'courses.shared' && inputs[index]?.slug === 'revoked') return {
          error: { message: 'private API error', code: -32004, data: { code: 'NOT_FOUND', httpStatus: 404, path: name } },
        };
        return { result: { data: fixtureProcedure(name, inputs[index] ?? {}, { origin: url.origin }) } };
      }));
    }
    return new Response('Unimplemented test API', { status: 501 });
  },
};
