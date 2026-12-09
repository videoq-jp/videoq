import { expect, it } from 'vitest';
import { fetchYoutubeDescriptions } from '../../src/integrations/youtube-description-provider';

it('reads descriptions through native workerd fetch and preserves text', async () => {
  const result = await fetchYoutubeDescriptions(['abcdefghijk'], 'worker-metadata-fixture');
  expect(result.get('abcdefghijk')).toEqual({ description: '日本語 😀\n00:00 Intro\nhttps://example.test?a=1&b=2' });
});

it('rejects redirects without following them or forwarding credentials', async () => {
  await expect(fetchYoutubeDescriptions(['redirect001'], 'worker-metadata-fixture'))
    .rejects.toMatchObject({ code: 'HTTP_302' });
});
