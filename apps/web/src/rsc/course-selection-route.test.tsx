import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createRequestScope, withRequestScope } from '../server/request-scope.server';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { loader } from './course-selection-route';
const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
const query = `_view=${view}&_request=${token}&_video=7`;
function request(path = `/en/videos/courses/42/_selection?${query}`, identity = 'member', status?: number) {
  const fetchApi = vi.fn(async (request: Request) => {
    const url = new URL(request.url), response = await api.fetch(request);
    if (!status || !url.pathname.includes('/api/trpc/')) return response;
    const output = await response.json();
    url.pathname.slice('/api/trpc/'.length).split(',').forEach((name, i) => {
      if (name === 'courses.get') output[i] = { error: { message: 'private selection diagnostic', code: -32603, data: { httpStatus: status } } };
    });
    return Response.json(output);
  });
  const scope = createRequestScope(new Request(`https://web.test${path}`, { headers: { Cookie: `better-auth.session_token=${identity}` } }), { apiOrigin: 'https://api.test', fetchApi, release: 'test', environment: 'test' });
  return { load: () => withRequestScope(scope, loader), fetchApi };
}
describe('isolated course selection Server resource', () => {
  it.each(['/videos/courses/42/_selection', '/en/videos/courses/42/_selection'])('returns only the requested prepared view at %s', async path => {
    const { load, fetchApi } = request(`${path}?${query}`);
    const result = await load();
    expect(result.data.selection).toMatchObject({ ok: true, view, request: token, subject: 'member', courseId: 42, videoId: 7 });
    if (!result.data.selection.ok) throw new Error('Missing prepared view');
    expect(result.data.selection.playback).toEqual({ id: 7, source_type: 'uploaded' });
    expect(result.data.selection.media.type).toBe('video');
    expect(renderToStaticMarkup(result.data.selection.heading)).toContain('計測用の講義動画');
    expect(JSON.stringify(result)).not.toMatch(/share_slug|"account"|"course"|"videos"|"transcript"/);
    expect(fetchApi.mock.calls.some(([request]) => new URL(request.url).pathname.includes('account.me'))).toBe(false);
  });
  it('keeps selection failure distinct from a successful empty view', async () => {
    const result = await request(undefined, 'member', 500).load();
    expect(result).toMatchObject({ data: { selection: { ok: false, missing: false, view, request: token, courseId: 42, videoId: 7 } }, init: { status: 503 } });
    expect(JSON.stringify(result)).not.toContain('private selection diagnostic');
  });
  it('returns a recoverable 404 for an absent membership without fetching another video', async () => {
    const { load, fetchApi } = request(`/en/videos/courses/42/_selection?${query.replace('_video=7', '_video=99')}`);
    expect(await load()).toMatchObject({ data: { selection: { ok: false, missing: true } }, init: { status: 404 } });
    expect(fetchApi.mock.calls.some(([request]) => new URL(request.url).pathname.includes('videos.get'))).toBe(false);
  });
  it.each([401, 403, 410])('preserves API admission status %s', async status => {
    await expect(request(undefined, 'member', status).load()).rejects.toMatchObject({ status });
  });
  it.each(['', `_view=bad&_request=${token}&_video=7`, `_view=${view}&_request=bad&_video=7`, `_view=${view}&_request=${token}&_video=1e2`])('rejects malformed controls before the API: %s', async query => {
    const { load, fetchApi } = request(`/en/videos/courses/42/_selection?${query}`);
    await expect(load()).rejects.toMatchObject({ status: 400 }); expect(fetchApi).not.toHaveBeenCalled();
  });
  it('cleans the expired-session return to the visible course', async () => {
    const { load } = request(undefined, 'expired');
    try { await load(); throw new Error('Expected login redirect'); }
    catch (error) { expect(error).toBeInstanceOf(Response); expect((error as Response).headers.get('Location')).toBe('/en/login?next=%2Fen%2Fvideos%2Fcourses%2F42'); }
  });
});
