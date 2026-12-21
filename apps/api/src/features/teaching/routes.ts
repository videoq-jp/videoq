import {createTeachingRepository} from '../../persistence/factory';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { requireAuth, sessionMethod } from '../../middleware/auth';
import { ApiError, toErrorBody } from '../../shared/errors';
import type { AppEnv } from '../../types/bindings';
import { connectTeachingCourse, reviewTeachingTicket } from './service';
const opaque = z.string().regex(/^[a-f0-9]{64}$/);
export const teachingRoutes = new Hono<AppEnv>();
teachingRoutes.use('*', bodyLimit({ maxSize: 8192 }));
teachingRoutes.use('*', requireAuth(sessionMethod));
teachingRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  if (c.req.method !== 'GET') {
    const allowed = [c.env.FRONTEND_URL, ...(c.env.CORS_ALLOW_ORIGIN ?? '').split(',')].filter(Boolean).map(value => new URL(value).origin);
    if (!c.req.header('Origin') || !allowed.includes(c.req.header('Origin')!)) return c.json(toErrorBody('FORBIDDEN', 'Invalid origin.'), 403);
  }
  await next();
});
teachingRoutes.onError((error, c) => error instanceof z.ZodError ? c.json(toErrorBody('VALIDATION_ERROR', 'Invalid connection request.'), 400) : error instanceof ApiError ? c.json(toErrorBody(error.code, error.message), error.status)
  : c.json(toErrorBody('INTERNAL_ERROR', 'The teaching connection is unavailable.'), 500));
teachingRoutes.post('/review', async c => {
  const input = z.object({ ticket: opaque }).strict().parse(await c.req.json());
  const ticket = await reviewTeachingTicket(c.env, input.ticket, c.var.userId!);
  const courses=await (await createTeachingRepository(c.env)).courses(c.var.userId!);
  return c.json({ provider: ticket.provider, title: ticket.title, teacherName: ticket.teacherName, contextId: ticket.contextId, courses });
});
teachingRoutes.post('/connect', async c => {
  const input = z.object({ ticket: opaque, courseId: z.number().int().positive().safe().optional() }).strict().parse(await c.req.json());
  return c.json(await connectTeachingCourse(c.env, input.ticket, c.var.userId!, input.courseId));
});
teachingRoutes.get('/connections',async c=>c.json({connections:await (await createTeachingRepository(c.env)).connections(c.var.userId!)}));
teachingRoutes.post('/connections/:id/disconnect', async c => {
  if (!z.uuid().safeParse(c.req.param('id')).success) return c.json(toErrorBody('VALIDATION_ERROR', 'Invalid connection.'), 400);
  // Keep the context claimed by its owner so another co-teacher cannot take it over.
  const disconnected=await (await createTeachingRepository(c.env)).disconnect(c.req.param('id'),c.var.userId!);
  return disconnected?c.json({disconnected:true}):c.json(toErrorBody('NOT_FOUND','Connection not found.'),404);
});
