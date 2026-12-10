import { expect, it } from 'vitest';
import { feedbackRatedRatio } from '../src/tools/management';

it('reports the share of rated answers for chat analytics', () => {
  expect(feedbackRatedRatio({ good: 4, bad: 0, none: 301 })).toBe(0.013);
  expect(feedbackRatedRatio({ good: 0, bad: 0, none: 0 })).toBeNull();
});
