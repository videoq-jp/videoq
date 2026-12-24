import { expect, it } from 'vitest';
import { verifiedChannelIds } from '../../src/features/youtube-channels/oauth';
import type { Bindings } from '../../src/types/bindings';

// Runs in workerd with the production compatibility flags. `redirect: "error"` throws there
// before any request is sent, which broke the token exchange in production (#2176).
it('exchanges the code and lists the channels through native workerd fetch', async () => {
  const env = { YOUTUBE_OAUTH_CLIENT_ID: 'worker-youtube-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'worker-youtube-secret' } as Bindings;
  await expect(verifiedChannelIds(env, 'https://videoq.jp', 'worker-youtube-code', 'v'.repeat(43)))
    .resolves.toEqual(['UC' + 'w'.repeat(22)]);
});
