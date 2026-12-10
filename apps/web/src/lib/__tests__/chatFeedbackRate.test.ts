import { describe, expect, it } from 'vitest';
import { feedbackRatePercent } from '../../application/chat-feedback';

describe('feedbackRatePercent', () => {
  it('reports the rated share of answers as a whole percent', () => {
    expect(feedbackRatePercent({ good: 4, bad: 0, none: 301 })).toBe(1);
    expect(feedbackRatePercent({ good: 3, bad: 1, none: 4 })).toBe(50);
  });
  it('returns null when there are no answers', () => {
    expect(feedbackRatePercent({ good: 0, bad: 0, none: 0 })).toBeNull();
  });
});
