import { expect, it } from 'vitest';
import { fetchYoutubeDescription } from '../../src/integrations/youtube-description-provider';

it('imports metadata through native workerd fetch and preserves text', async () => {
  await expect(fetchYoutubeDescription('abcdefghijk', 'worker-metadata-fixture'))
    .resolves.toBe('日本語 😀\n00:00 Intro\nhttps://example.test?a=1&b=2');
});

it('rejects redirects without following them or forwarding credentials', async () => {
  await expect(fetchYoutubeDescription('redirect001', 'worker-metadata-fixture'))
    .rejects.toMatchObject({ code: 'HTTP_302' });
});
