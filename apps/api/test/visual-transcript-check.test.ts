import { describe, expect, it } from 'vitest';
import { checkVisualNumbersAgainstTranscript, extractNumbers } from '../src/domain/media/visual-transcript-check';

describe('extractNumbers', () => {
  it('treats commas as list separators and normalizes full-width digits', () => {
    expect([...extractNumbers('1, 4, 6,16,24,36,256')]).toEqual(['1', '4', '6', '16', '24', '36', '256']);
    expect([...extractNumbers('分母は２５６、係数0.50')]).toEqual(['256', '0.5']);
  });
});

describe('checkVisualNumbersAgainstTranscript', () => {
  // Observed failure: a 5x5 weighted-average kernel was read as 64/36 and then
  // 8/32/36, while the speaker states 1, 4, 6, 16, 24, 36 over 256.
  const spoken = ['係数は 1, 4, 6, 4, 1 と 4, 16, 24, 16, 4、中央は 36 です', '分母は 256 になります'];
  it('flags image-only numbers when nearby subtitles state numbers', () => {
    const check = checkVisualNumbersAgainstTranscript(['中央 64、隣 36、分母 256'], spoken);
    expect(check.status).toBe('mismatch');
    expect(check.visual_only_numbers).toEqual(['64']);
    expect(check.transcript_numbers).toEqual(['1', '4', '6', '16', '24', '36', '256']);
  });
  it('reports consistency when every image number is spoken', () => {
    expect(checkVisualNumbersAgainstTranscript(['1 4 6 4 1 / 256'], spoken).status).toBe('consistent');
  });
  it('does not claim a mismatch when either side has no numbers', () => {
    expect(checkVisualNumbersAgainstTranscript(['中央 64'], ['平滑化のフィルタです'])).toMatchObject({ status: 'not_comparable', visual_only_numbers: [] });
    expect(checkVisualNumbersAgainstTranscript(['フィルタの図'], spoken).status).toBe('not_comparable');
  });
});
