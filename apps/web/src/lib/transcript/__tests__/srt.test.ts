import { describe, expect, it } from 'vitest';
import { filterTranscriptSegments, parseSrtTranscript } from '@/lib/transcript/srt';
import srtCases from '../../../../../../packages/trpc/test-fixtures/srt.json';

describe('parseSrtTranscript', () => {
  it.each(srtCases)('follows the cross-runtime subtitle contract: $name', ({ srt, start }) => {
    const segments = parseSrtTranscript(srt);
    expect(segments.map(segment => segment.seconds)).toEqual(start === null ? [] : [start]);
  });
  it.each(['\n', '\r\n', '\r'])('parses SRT blocks with %j newlines into seekable segments', (newline) => {
    const srt = [
      '1',
      '00:00:01,250 --> 00:00:03,000',
      'Hello',
      'world',
      '',
      '2',
      '00:01:02.500 --> 00:01:04.000',
      'Second segment',
    ].join(newline);

    expect(parseSrtTranscript(srt)).toEqual([
      { timestamp: '00:00:01', seconds: 1.25, text: 'Hello world' },
      { timestamp: '00:01:02', seconds: 62.5, text: 'Second segment' },
    ]);
  });

  it('preserves numeric caption text after the timing line', () => {
    const srt = '1\n00:00:01,000 --> 00:00:03,000\n2026\n\n2\n00:00:04,000 --> 00:00:05,000\nThe answer is\n42';
    expect(parseSrtTranscript(srt).map((segment) => segment.text)).toEqual(['2026', 'The answer is 42']);
  });

  it('ignores malformed or empty caption blocks', () => {
    const srt = [
      'not a caption',
      '',
      '2',
      '00:00:10,000 --> 00:00:12,000',
      '',
      '3',
      '00:00:13,000 --> 00:00:15,000',
      'Valid caption',
    ].join('\n');

    expect(parseSrtTranscript(srt)).toEqual([
      { timestamp: '00:00:13', seconds: 13, text: 'Valid caption' },
    ]);
  });

  it.each([
    '00:00:01,000 --> missing',
    '00:00:02,000 --> 00:00:01,000',
    '00:61:00,000 --> 00:62:00,000',
    'Text mentioning 00:00:01,000 --> 00:00:02,000',
  ])('does not turn invalid timing text into a seek target (%s)', timing => {
    expect(parseSrtTranscript(`1\n${timing}\nCaption`)).toEqual([]);
  });
});

describe('filterTranscriptSegments', () => {
  const segments = [
    { timestamp: '00:00:01', seconds: 1, text: 'Opening remarks' },
    { timestamp: '00:00:05', seconds: 5, text: 'Deep dive into React patterns' },
  ];

  it('returns all segments for blank queries', () => {
    expect(filterTranscriptSegments(segments, '  ')).toEqual(segments);
  });

  it('filters segments case-insensitively by text', () => {
    expect(filterTranscriptSegments(segments, 'react')).toEqual([segments[1]]);
  });
});
