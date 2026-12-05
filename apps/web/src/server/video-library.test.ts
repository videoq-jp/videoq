import { describe, expect, it, vi } from 'vitest';
import api from '../../scripts/fixtures/rsc-api.mjs';
import { createRequestScope, withRequestScope } from './request-scope.server';
import { videoLibraryData, videoLibraryLoader } from './video-library.server';
import { accountData } from './account.server';

function setup(search = '', identity = 'member', locale = 'en') {
  const fetchApi = vi.fn((request: Request) => api.fetch(request));
  const scope = createRequestScope(new Request(`https://web.example.test/${locale === 'en' ? 'en/' : ''}videos${search}`, { headers: { Cookie: `better-auth.session_token=${identity}` } }), {
    apiOrigin: 'https://api.example.test', fetchApi, release: 'test', environment: 'test',
  });
  return { scope, fetchApi };
}

describe('server video library', () => {
  it('renders from one initial batch, shares account/loader reads, and exposes only metadata in loaderData', async () => {
    const { scope, fetchApi } = setup('?q=講義&status=completed&ordering=title_asc&tags=3,1,3');
    await withRequestScope(scope, async () => {
      expect(await videoLibraryLoader()).toEqual({ title: 'Library | VideoQ' });
      const [first, second, account] = await Promise.all([videoLibraryData(), videoLibraryData(), accountData()]);
      expect(first).toBe(second); expect(first.account).toBe(account);
      expect(first.query.tags).toEqual([1, 3]);
      expect(first.videos.data[0].title).toBe('計測用の講義動画');
    });
    const calls = fetchApi.mock.calls.map(([request]) => new URL(request.url));
    expect(calls.filter(url => url.pathname === '/api/auth/get-session')).toHaveLength(1);
    const batches = calls.filter(url => url.pathname.startsWith('/api/trpc/'));
    expect(batches).toHaveLength(1);
    expect(batches[0].pathname.split('/api/trpc/')[1].split(',').sort()).toEqual(['account.me', 'tags.list', 'videos.list', 'videos.statusCounts']);
    const names = batches[0].pathname.split('/api/trpc/')[1].split(',');
    const input = JSON.parse(batches[0].searchParams.get('input')!)[names.indexOf('videos.list')];
    expect(input).toEqual({ q: '講義', status: 'completed', ordering: 'title_asc', tags: [1, 3], limit: 24, cursor: 0 });
  });

  it('keeps concurrent account, filters and locale independent', async () => {
    const entries = [setup('?q=講義', 'admin', 'en'), setup('?status=processing&page=2', 'member', 'ja')];
    const result = await Promise.all(entries.map(({ scope }) => withRequestScope(scope, videoLibraryData)));
    expect(result.map(model => model.account.id)).toEqual(['admin', 'member']);
    expect(result.map(model => model.query.page)).toEqual([1, 2]);
    expect(result.map(model => model.videos.data.length)).toEqual([1, 0]);
    for (const [index, entry] of entries.entries()) expect(entry.fetchApi.mock.calls.every(([request]) => request.headers.get('Accept-Language') === (index === 0 ? 'en' : 'ja'))).toBe(true);
  });

  it('reads the complete tag catalog when it crosses an API page', async () => {
    const { scope, fetchApi } = setup();
    fetchApi.mockImplementation(async request => {
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/trpc/')) return api.fetch(request);
      const response = await api.fetch(request); const output = await response.json();
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      const inputs = JSON.parse(url.searchParams.get('input')!);
      names.forEach((name, index) => { if (name === 'tags.list') { const offset = inputs[index].offset; output[index] = { result: { data: { data: offset === 0 ? Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `Tag ${i + 1}`, color: 'gray' })) : [{ id: 101, name: 'Last', color: 'gray' }], meta: { total: 101, limit: 100, offset } } } }; } });
      return Response.json(output);
    });
    const result = await withRequestScope(scope, videoLibraryData);
    expect(result.tags).toHaveLength(101);
    expect(result.tags.some(tag => tag.id === 101)).toBe(true);
  });

  it.each(['expired', 'unavailable'])('fails closed before querying library data: %s', async identity => {
    const { scope, fetchApi } = setup('', identity);
    await expect(withRequestScope(scope, videoLibraryData)).rejects.toMatchObject({ status: identity === 'expired' ? 302 : 503 });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('keeps toolbar data on a list outage and returns safe metadata with HTTP 503', async () => {
    const { scope } = setup('?q=lecture&status=completed', 'library-unavailable');
    await withRequestScope(scope, async () => {
      const model = await videoLibraryData();
      expect(model.listUnavailable).toBe(true);
      expect(model.videos.data).toEqual([]);
      expect(model.query.q).toBe('lecture');
      expect(model.query.status).toBe('completed');
      expect(model.account.id).toBe('member');
      const result = await videoLibraryLoader();
      expect(result).toMatchObject({ data: { title: 'Library | VideoQ' }, init: { status: 503 } });
      expect(JSON.stringify(result)).not.toContain('private upstream');
    });
  });

  it.each([401, 403])('does not turn list admission status %s into a visible results error', async status => {
    const { scope, fetchApi } = setup();
    fetchApi.mockImplementation(async request => {
      const response = await api.fetch(request);
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/trpc/')) return response;
      const output = await response.json();
      const names = url.pathname.slice('/api/trpc/'.length).split(',');
      names.forEach((name, index) => {
        if (name === 'videos.list') output[index] = { error: { message: 'private admission failure', code: -32603, data: { httpStatus: status } } };
      });
      return Response.json(output);
    });
    await expect(withRequestScope(scope, videoLibraryData)).rejects.toMatchObject({ status });
  });

  it('rejects invalid text without sending it to the API', async () => {
    const { scope, fetchApi } = setup('?q=bad%00text');
    await expect(withRequestScope(scope, videoLibraryData)).rejects.toMatchObject({ status: 400 });
    expect(fetchApi).toHaveBeenCalledTimes(1);
  });

  it('canonicalizes a case variant before reading data and rejects an unknown locale prefix', async () => {
    const entry = setup();
    const canonicalize = createRequestScope(new Request('https://web.example.test/en/VIDEOS?q=lecture'), entry.scope.runtime);
    try { await withRequestScope(canonicalize, videoLibraryData); throw new Error('Expected canonical document'); }
    catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).headers.get('Location')).toBe('/en/videos?q=lecture');
      expect((error as Response).headers.get('X-Remix-Reload-Document')).toBe('true');
    }
    const invalid = createRequestScope(new Request('https://web.example.test/EN/videos'), entry.scope.runtime);
    await expect(withRequestScope(invalid, videoLibraryData)).rejects.toMatchObject({ status: 404 });
    expect(entry.fetchApi).not.toHaveBeenCalled();
  });

});
