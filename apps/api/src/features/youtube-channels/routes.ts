import { Hono } from 'hono';
import { z } from 'zod';
import { features } from '../../lib/deployment';
import { requireAuth, sessionMethod } from '../../middleware/auth';
import { randomSecret, sha256Hex } from '../../shared/crypto';
import { consumeCredential, putCredential, readCredential } from '../lti/store';
import { createPublicCourseRepository } from '../../persistence/factory';
import { publicCourseService } from '../../integrations/public-courses';
import type { AppEnv } from '../../types/bindings';
import { verifiedChannelIds, youtubeAuthorizationURL, youtubeOAuthConfigured } from './oauth';

/** Browser redirects for YouTube channel verification (#2176). */
export const youtubeChannelRoutes = new Hono<AppEnv>();

const STATE_KIND = 'youtube-channel-oauth';
const oauthState = z.object({ verifier: z.string().min(1), userId: z.string().min(1) });
const frontend = (env: AppEnv['Bindings']) => (env.FRONTEND_URL ?? 'https://videoq.jp').replace(/\/+$/, '');
const settings = (env: AppEnv['Bindings'], result: string) => `${frontend(env)}/settings?youtube_channels=${result}#youtube-channels`;

youtubeChannelRoutes.get('/connect', requireAuth(sessionMethod), async c => {
  if (!features(c.env).youtube || !(await youtubeOAuthConfigured(c.env))) return c.redirect(settings(c.env, 'unavailable'), 302);
  const state = randomSecret(), verifier = randomSecret();
  // The state is single-use, bound to this account, and expires in ten minutes.
  await putCredential(c.env, await sha256Hex(state), STATE_KIND, { verifier, userId: c.var.userId! }, 600);
  const url = await youtubeAuthorizationURL(c.env, new URL(c.req.url).origin, state, verifier);
  c.header('Cache-Control', 'no-store');
  return c.redirect(url.toString(), 302);
});

youtubeChannelRoutes.get('/callback', requireAuth(sessionMethod), async c => {
  c.header('Cache-Control', 'no-store');
  const state = c.req.query('state'), code = c.req.query('code');
  if (!state || !code || !features(c.env).youtube || !(await youtubeOAuthConfigured(c.env))) return c.redirect(settings(c.env, 'failed'), 302);
  // consumeCredential only reports whether the row was deleted, so read the state first and
  // then consume it; a state can be used once, by the account that started the flow.
  const id = await sha256Hex(state);
  const stored = oauthState.safeParse(await readCredential(c.env, id, STATE_KIND).catch(() => null));
  if (!stored.success || stored.data.userId !== c.var.userId || !(await consumeCredential(c.env, id, STATE_KIND).catch(() => false))) {
    return c.redirect(settings(c.env, 'failed'), 302);
  }
  let channelIds: string[];
  try {
    channelIds = await verifiedChannelIds(c.env, new URL(c.req.url).origin, code, stored.data.verifier);
  } catch {
    return c.redirect(settings(c.env, 'failed'), 302);
  }
  if (!channelIds.length) return c.redirect(settings(c.env, 'none'), 302);
  await (await createPublicCourseRepository(c.env)).addVerifiedChannels(c.var.userId, channelIds);
  await (await publicCourseService(c.env)).refreshOwnerCourses(c.var.userId);
  return c.redirect(settings(c.env, 'connected'), 302);
});
