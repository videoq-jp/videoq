/** Synthetic evidence server for client verification; binds only to loopback. */
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { StreamableHTTPTransport } from '@hono/mcp';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { appendFileSync } from 'node:fs';
import { registerCommonSkill, COMMON_SKILL_INSTRUCTIONS } from '../src/features/mcp/common-skill';
import { handleModernMcp } from '../src/features/mcp/modern-http';
import type { AppEnv } from '../src/types/bindings';

const port = Number(process.env.VIDEOQ_FIXTURE_PORT ?? '18731');
const trace = process.env.VIDEOQ_FIXTURE_TRACE;
const app = new Hono<AppEnv>();
app.post('/mcp', async c => {
  const body: unknown = await c.req.json();
  const request = z.object({ method: z.string(), params: z.unknown().optional() }).parse(body);
  if (trace) appendFileSync(trace, JSON.stringify({ at: new Date().toISOString(), method: request.method, params: request.params }) + '\n');
  const workflow = c.req.query('workflow') !== 'off';
  const scenario = c.req.query('scenario') ?? 'relevant';
  const server = new McpServer({ name: 'videoq-synthetic-verification', version: '1.0.0' }, workflow ? { instructions: COMMON_SKILL_INSTRUCTIONS } : {});
  if (workflow) registerCommonSkill(server);
  const tool = (name: string, description: string, inputSchema: Record<string, z.ZodType>, result: unknown) => server.registerTool(name, {
    description, inputSchema, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  }, () => {
    const searching = name === 'search_scenes';
    if ((searching || name === 'read_video_window') && scenario === 'outage') return { isError: true, content: [{ type: 'text', text: 'Synthetic evidence service unavailable (503).' }] };
    const value = scenario === 'empty'
      ? searching ? { scenes: [] } : name === 'read_video_window' ? { video_id: 10, video_title: 'Retry safety (synthetic)', cues: [] } : result
      : result;
    return { content: [{ type: 'text', text: JSON.stringify(value) }] };
  });
  tool('list_courses', 'List accessible VideoQ courses.', {}, { courses: [{ id: 1, name: 'Reliable HTTP clients (synthetic verification course)' }] });
  tool('get_course_info', 'Read course metadata and videos.', { course_id: z.number() }, { id: 1, name: 'Reliable HTTP clients', videos: [{ id: 10, title: 'Retry safety (synthetic)' }], videos_meta: { next_offset: null } });
  tool('search_scenes', 'Search course subtitles for implementation knowledge.', { course_id: z.number(), query: z.string() }, { scenes: [{ video_id: 10, video_title: 'Retry safety (synthetic)', start: 60, end: 90, text: 'Retry only transient failures, and only when the operation is safe to repeat.' }] });
  tool('read_video_window', 'Read subtitle context and conditions around a scene.', { course_id: z.number(), video_id: z.number(), start_seconds: z.number().optional(), end_seconds: z.number().optional() }, { video_id: 10, video_title: 'Retry safety (synthetic)', cues: [
    { start: 60, end: 75, text: 'Retry transient transport failures and HTTP 503 with a bounded attempt count.' },
    { start: 75, end: 90, text: 'An operation must be idempotent to retry safely. For a payment request, require a stable idempotency key across attempts; without one do not retry.' },
    { start: 90, end: 105, text: 'HTTP 400 is not transient. Test that it is not retried, and that an exhausted transient failure is surfaced.' },
  ] });
  const modern = workflow ? await handleModernMcp(c, server) : undefined;
  if (modern) return modern;
  const transport = new StreamableHTTPTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(c);
});
serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, info => console.log(`Synthetic VideoQ fixture listening on http://127.0.0.1:${info.port}/mcp`));
