import { expect, it, vi } from 'vitest';
import { locateBestCue, evidenceSeconds } from '../src/domain/search/scene-cue-location';
import { createSceneSearchService } from '../src/features/evidence/scene-search-service';

const srt = [
  '1\n00:01:00,000 --> 00:01:05,000\n今日は平滑化について話します',
  '2\n00:01:30,000 --> 00:01:36,000\n5×5の加重平均フィルタは係数の合計を256で割ります',
  '3\n00:02:10,000 --> 00:02:15,000\n次にエッジ検出を見ます',
  '4\n00:09:00,000 --> 00:09:05,000\n加重平均フィルタの復習',
].join('\n\n');

it('points to the cue inside the interval that best shares the query wording', () => {
  expect(locateBestCue(srt, 60, 180, '加重平均フィルタの係数')).toMatchObject({ startTime: '00:01:30,000', endTime: '00:01:36,000' });
  // A better-matching cue outside the interval is never chosen.
  expect(locateBestCue(srt, 120, 180, '加重平均フィルタの復習')).toBeNull();
  expect(evidenceSeconds('00:01:30')).toBe(90);
});

it('adds best_cue only to coarse transcript scenes and loads each video once', async () => {
  const execute = createSceneSearchService([1]);
  const hits = [
    { videoId: 1, videoTitle: 'V', startTime: '00:01:00', endTime: '00:03:00', content: 'long chunk' },
    { videoId: 1, videoTitle: 'V', startTime: '00:01:00', endTime: '00:02:30', content: 'another long chunk' },
    { videoId: 1, videoTitle: 'V', startTime: '00:01:30', endTime: '00:01:36', content: 'short' },
  ];
  const loadTranscript = vi.fn().mockResolvedValue(srt);
  const result = await execute({ query: '加重平均フィルタの係数', video_ids: null }, { checkCancelled: vi.fn(), search: vi.fn().mockResolvedValue(hits), loadTranscript });
  const scenes = (result as { scenes: Record<string, unknown>[] }).scenes;
  expect(scenes[0].best_cue).toMatchObject({ startTime: '00:01:30,000' });
  expect(scenes[1].best_cue).toMatchObject({ startTime: '00:01:30,000' });
  expect(scenes[2]).not.toHaveProperty('best_cue');
  expect(loadTranscript).toHaveBeenCalledTimes(1);
});
