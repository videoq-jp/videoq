import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Bindings } from '../src/types/bindings';

const fixture = vi.hoisted(() => ({ search: vi.fn(), close: vi.fn() }));
vi.mock('../src/repositories/vector-repository', () => ({
  openSceneSearch: async () => ({ search: fixture.search, close: fixture.close }),
}));
vi.mock('../src/repositories/course-repository', () => ({ getCourseInfo: vi.fn() }));
vi.mock('../src/repositories/video-evidence-repository', () => ({ getVideoEvidence: vi.fn() }));
const { runRag, streamRag } = await import('../src/features/chat/rag');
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

it.each([false, true])('starts the AI fixture as a CLI (projected ConfigMap=%s)', async projected => {
  const directory = await mkdtemp(join(tmpdir(), 'videoq-inference-entry-'));
  const version = join(directory, '..version');
  await mkdir(version);
  const regularFile = join(version, 'inference.mjs');
  await copyFile(new URL('../../../.github/onprem-lab/inference.mjs', import.meta.url), regularFile);
  // Kubernetes projects ConfigMaps through both a version link and a file link.
  await symlink('..version', join(directory, '..data'));
  const projectedFile = join(directory, 'inference.mjs');
  await symlink('..data/inference.mjs', projectedFile);
  const child = fork(projected ? projectedFile : await realpath(regularFile), [], {
    execArgv: [], silent: true,
    env: { ...process.env, VIDEOQ_LAB_INFERENCE_PORT: '0' },
  });
  try {
    const port = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', code => reject(new Error(`Fixture exited before listening: ${code}`)));
      child.once('message', message => {
        if (typeof message === 'object' && message !== null && 'port' in message
          && typeof message.port === 'number' && Number.isInteger(message.port) && message.port > 0) resolve(message.port);
        else reject(new Error('Invalid fixture listening receipt'));
      });
    });
    const response = await fetch(`http://127.0.0.1:${port}/counts`);
    expect(response.status).toBe(200);
    const counts: unknown = await response.json();
    expect(counts).toEqual({ transcription: 0, embeddings: 0, chat: 0 });
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
