import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from '../server/request-scope.server';
import { loader } from './shared-course-selection-route';

const view = '10000000-0000-4000-8000-000000000001', token = '20000000-0000-4000-8000-000000000002';
const query = `_view=${view}&_request=${token}&_video=7`;
function request(path = `/en/share/sample/_selection?${query}`, status?: number) {
  const fetchApi = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    expect(url.pathname).toBe('/api/trpc/courses.shared');
    if (status) return Response.json([{ error: { message: 'private shared diagnostic', code: -32603, data: { httpStatus: status } } }]);
    return api.fetch(request);
  });
  const scope = createRequestScope(new Request(`https://web.test${path}`), { apiOrigin: 'https://api.test', fetchApi, release: 'test', environment: 'test' });
  return { load: () => withRequestScope(scope, loader), fetchApi };
}
describe('public shared selection Server resource', () => {
  it.each(['/share/sample/_selection', '/en/share/sample/_selection'])('returns only the selected original view without a session at %s', async path => {
    const { load, fetchApi } = request(`${path}?${query}`);
    const result = await load();
    expect(result.data.selection).toMatchObject({ ok: true, view, request: token, slug: 'sample', courseId: 42, videoId: 7 });
    if (!result.data.selection.ok) throw new Error('Missing selection');
    const { selection } = result.data;
    expect(selection.playback).toEqual({ id: 7, source_type: 'uploaded' });
    expect(new URL(selection.media.props.src as string).searchParams.get('share_slug')).toBe('sample');
    expect(renderToStaticMarkup(selection.heading)).toContain('計測用の講義動画');
    expect(JSON.stringify(selection)).not.toMatch(/"account":|"subject":|"course":|"videos":|"transcript":|"source_url":/);
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
  it.each([401, 403, 410])('preserves shared API admission status %s', async status => {
    await expect(request(undefined, status).load()).rejects.toMatchObject({ status });
  });
  it.each([404, 500])('returns a sanitized recoverable shared failure for %s', async status => {
    const result = await request(undefined, status).load();
    expect(result).toMatchObject({ data: { selection: { ok: false, missing: status === 404, view, request: token, videoId: 7 } }, init: { status: status === 404 ? 404 : 503 } });
    expect(JSON.stringify(result)).not.toContain('private shared diagnostic');
  });
  it('does not fetch a video that is absent from the shared course', async () => {
    const { load, fetchApi } = request(`/share/sample/_selection?${query.replace('_video=7', '_video=999')}`);
    expect(await load()).toMatchObject({ data: { selection: { ok: false, missing: true } }, init: { status: 404 } });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });
  it.each(['', `_view=bad&_request=${token}&_video=7`, `_view=${view}&_request=bad&_video=7`, `_view=${view}&_request=${token}&_video=1e2`])('rejects malformed selection controls before reading the API: %s', async query => {
    const { load, fetchApi } = request(`/share/sample/_selection?${query}`);
    await expect(load()).rejects.toMatchObject({ status: 400 });
    expect(fetchApi).not.toHaveBeenCalled();
  });
});
