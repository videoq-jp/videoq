import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Bindings } from '../src/types/bindings';

const fixture = vi.hoisted(() => ({ search: vi.fn(), close: vi.fn() }));
vi.mock('../src/repositories/vector-repository', () => ({
  openSceneSearch: async () => ({ search: fixture.search, close: fixture.close }),
}));
vi.mock('../src/repositories/course-repository', () => ({ getCourseInfo: vi.fn() }));
vi.mock('../src/repositories/video-evidence-repository', () => ({ getVideoEvidence: vi.fn() }));
const { runRag, streamRag } = await import('../src/lib/rag');
let server: Server;
let baseUrl: string;
beforeAll(async () => {
  const moduleUrl = new URL('../../../.github/onprem-lab/inference.mjs', import.meta.url);
  const module = await import(moduleUrl.href) as { createInferenceServer: () => Server };
  server = module.createInferenceServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(async () => {
  server?.closeAllConnections();
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
});
beforeEach(() => {
  fixture.close.mockClear();
  fixture.search.mockReset().mockResolvedValue([{
    videoId: 1, videoTitle: 'Onprem Lab', startTime: '00:00:00', endTime: '00:00:02',
    content: 'VideoQ runs on Kubernetes.',
  }]);
});

describe.each([false, true])('onprem AI protocol (separate tool schema=%s)', separate => {
  it.each([false, true])('plans, searches and answers through the real model adapter (stream=%s)', async stream => {
    const env = { OPENAI_API_KEY: 'local-fixture', OPENAI_BASE_URL: baseUrl,
      LLM_MODEL: 'videoq-chat', LLM_SEPARATE_TOOL_SCHEMA: String(separate) } as Bindings;
    const input = { ownerUserId: '00000000-0000-4000-8000-000000000005', courseId: 3,
      videoIds: [1], messages: [{ role: 'user', content: 'Where does VideoQ run?' }] };
    let result: Awaited<ReturnType<typeof runRag>> | undefined;
    if (stream) {
      for await (const chunk of streamRag(env, input)) if ('final' in chunk) result = chunk.final;
    } else result = await runRag(env, input);
    expect(fixture.search).toHaveBeenCalledTimes(1);
    expect(fixture.search).toHaveBeenCalledWith('VideoQ Kubernetes', undefined, expect.any(AbortSignal));
    expect(result?.answer.segments).toEqual([{ text: 'VideoQ runs on Kubernetes.', sourceIds: [1] }]);
    expect(result?.answer.sources).toHaveLength(1);
    expect(fixture.close).toHaveBeenCalledTimes(1);
  });
});
