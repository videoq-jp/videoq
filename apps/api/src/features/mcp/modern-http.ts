import type { Context } from 'hono';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker';
import { McpError, SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import type { AppEnv } from '../../types/bindings';
import { COMMON_SKILL_INSTRUCTIONS } from './common-skill';

export const MODERN_MCP_VERSION = '2026-07-28';
const supported = [MODERN_MCP_VERSION, ...SUPPORTED_PROTOCOL_VERSIONS];
const requestSchema = z.object({
  jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number()]), method: z.string(),
  params: z.object({ _meta: z.record(z.string(), z.unknown()) }).passthrough(),
});
const resultSchema = z.object({}).passthrough();
const cache = { resultType: 'complete', ttlMs: 0, cacheScope: 'private' };

/** New per-request metadata binding, backed by the same authorized tool handlers as legacy MCP. */
export async function handleModernMcp(c: Context<AppEnv>, server: McpServer): Promise<Response | undefined> {
  if (c.req.method !== 'POST') return;
  const body: unknown = await c.req.json().catch(() => undefined);
  const raw = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : undefined;
  const headerVersion = c.req.header('MCP-Protocol-Version');
  const params = raw?.params as Record<string, unknown> | undefined;
  const meta = params?._meta as Record<string, unknown> | undefined;
  const bodyVersion = meta?.['io.modelcontextprotocol/protocolVersion'];
  const modern = raw?.method === 'server/discover' ||
    (headerVersion !== undefined && !SUPPORTED_PROTOCOL_VERSIONS.includes(headerVersion)) ||
    (typeof bodyVersion === 'string' && !SUPPORTED_PROTOCOL_VERSIONS.includes(bodyVersion));
  if (!modern) return;
  const id = typeof raw?.id === 'number' || typeof raw?.id === 'string' ? raw.id : null;
  const fail = (status: 400 | 403 | 404 | 500, code: number, message: string, data?: unknown) =>
    c.json({ jsonrpc: '2.0', id, error: { code, message, ...(data === undefined ? {} : { data }) } }, status);
  c.header('Cache-Control', 'no-store');
  const origin = c.req.header('Origin');
  const allowedOrigins = (c.env.CORS_ALLOW_ORIGIN ?? '').split(',').map(value => value.trim());
  if (origin && origin !== new URL(c.req.url).origin && !allowedOrigins.includes(origin)) {
    return fail(403, -32000, 'Origin not allowed');
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return fail(400, -32600, 'Invalid modern MCP request');
  const request = parsed.data;
  if (!headerVersion || headerVersion !== bodyVersion || c.req.header('Mcp-Method') !== request.method) {
    return fail(400, -32020, 'Missing or mismatched request headers');
  }
  if (bodyVersion !== MODERN_MCP_VERSION) return fail(400, -32022, 'Unsupported protocol version', { supported, requested: bodyVersion });
  const clientInfo = meta?.['io.modelcontextprotocol/clientInfo'];
  if ((clientInfo !== undefined && !z.object({ name: z.string(), version: z.string() }).safeParse(clientInfo).success) ||
      !z.record(z.string(), z.unknown()).safeParse(meta?.['io.modelcontextprotocol/clientCapabilities']).success) {
    return fail(400, -32602, 'Missing required client metadata');
  }
  if (['tools/call', 'resources/read', 'prompts/get'].includes(request.method)) {
    const expected = request.method === 'resources/read' ? request.params.uri : request.params.name;
    let name = c.req.header('Mcp-Name');
    if (name?.startsWith('=?base64?') && name.endsWith('?=')) {
      try {
        name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(Uint8Array.from(atob(name.slice(9, -2)), char => char.charCodeAt(0)));
      } catch { return fail(400, -32020, 'Invalid encoded Mcp-Name'); }
    }
    if (typeof expected !== 'string' || name !== expected) return fail(400, -32020, 'Missing or mismatched Mcp-Name');
  }
  if (request.method === 'server/discover') return c.json({ jsonrpc: '2.0', id, result: {
    ...cache, supportedVersions: supported,
    capabilities: { tools: {}, resources: {}, extensions: { 'io.modelcontextprotocol/skills': {} } },
    _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'videoq-api', version: '0.3.0' } },
    instructions: COMMON_SKILL_INSTRUCTIONS,
  } });
  if (!['ping', 'tools/list', 'tools/call', 'resources/list', 'resources/templates/list', 'resources/read', 'skills/list', 'skills/get'].includes(request.method)) {
    return fail(404, -32601, 'Method not found');
  }
  // The SDK still speaks the initialize-based revision internally. No version
  // header is rewritten and no legacy transport is presented as a modern one.
  const client = new Client({ name: 'videoq-modern-binding', version: '1.0.0' }, { jsonSchemaValidator: new CfWorkerJsonSchemaValidator() });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const result = await client.request({ method: request.method, params: request.params }, resultSchema, { signal: c.req.raw.signal, timeout: 180_000 });
    return c.json({ jsonrpc: '2.0', id, result: { ...cache, ...result } });
  } catch (error) {
    if (error instanceof McpError) {
      const status = error.code === -32601 ? 404 : error.code === -32602 || error.code === -32600 ? 400 : 500;
      return fail(status, error.code, error.code === -32603 ? 'MCP request failed' : error.message);
    }
    return fail(500, -32603, 'MCP request failed');
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
}
