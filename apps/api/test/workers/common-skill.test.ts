import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppEnv, Bindings } from '../../src/types/bindings';
import { createVideoqMcpServer } from '../../src/features/mcp/server';
import { handleModernMcp } from '../../src/features/mcp/modern-http';

describe('common Skill in workerd', () => {
  it('discovers and reads the packaged Skill through the modern binding without storage', async () => {
    const app = new Hono<AppEnv>();
    app.post('/mcp', async c => {
      const server = createVideoqMcpServer({ env: {} as Bindings, userId: 'fixture-user', canWrite: false, signal: c.req.raw.signal });
      return await handleModernMcp(c, server) ?? c.text('Unexpected legacy request', 400);
    });
    const request = async (method: string, params: Record<string, unknown> = {}) => {
      const response = await app.request('http://localhost/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': method,
          ...(method === 'resources/read' ? { 'Mcp-Name': String(params.uri) } : {}),
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {
          ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} },
        } }),
      }, {});
      expect(response.status).toBe(200);
      return await response.json<{ result: { capabilities?: Record<string, unknown>; skills?: { uri: string; resources: { digest: string; size: number }[] }[]; contents?: { text: string }[] } }>();
    };
    expect((await request('server/discover')).result.capabilities).toHaveProperty('extensions');
    const entry = (await request('skills/list')).result.skills![0];
    const read = await request('resources/read', { uri: entry.uri });
    const bytes = new TextEncoder().encode(read.result.contents![0].text);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
    expect(entry.resources[0]).toMatchObject({ size: bytes.length, digest: `sha256:${hash}` });
  });
});
