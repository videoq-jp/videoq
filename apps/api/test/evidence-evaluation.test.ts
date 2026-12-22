import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluationManifestSchema, scoreAbsent, scoreSearch, scoreVisualNumbers, summarizeEvaluation, type EvaluationCase } from '../src/features/evidence/evidence-evaluation';

const manifest = evaluationManifestSchema.parse(JSON.parse(readFileSync(new URL('./fixtures/evidence-evaluation.example.json', import.meta.url), 'utf8')));
const [search, absent, visual] = manifest.cases as [Extract<EvaluationCase, { kind: 'search' }>, Extract<EvaluationCase, { kind: 'absent' }>, Extract<EvaluationCase, { kind: 'visual_numbers' }>];
const scene = (videoId: number, startTime: string, endTime: string, extra = {}) => ({ videoId, startTime, endTime, ...extra });

describe('evidence evaluation manifest', () => {
  it('accepts the documented example and rejects duplicate or identifying IDs', () => {
    expect(manifest.cases).toHaveLength(3);
    expect(() => evaluationManifestSchema.parse({ version: 1, cases: [absent, absent] })).toThrow();
    expect(() => evaluationManifestSchema.parse({ version: 1, cases: [{ ...absent, id: 'Robot Vision 第3回' }] })).toThrow();
  });
});

describe('scoring', () => {
  it('ranks the first scene overlapping an expected interval and checks its best cue', () => {
    const score = scoreSearch(search, { relevance: { weak_match: false }, scenes: [
      scene(10, '00:05:00', '00:06:00'),
      scene(10, '00:01:00', '00:03:00', { best_cue: { startTime: '00:01:30,000', endTime: '00:01:36,000' } }),
    ] });
    expect(score).toMatchObject({ rank: 2, cue_hit: true, weak_match: false });
    expect(scoreSearch(search, 'No subtitle scenes matched this query.')).toMatchObject({ rank: null, scene_count: 0 });
  });
  it('credits absent questions only when the result signals a weak match or nothing', () => {
    expect(scoreAbsent(absent, { relevance: { weak_match: true, best_relevance: 0.3 }, scenes: [scene(10, '00:00:00', '00:01:00')] })).toMatchObject({ flagged_weak: true, best_relevance: 0.3 });
    expect(scoreAbsent(absent, { relevance: { weak_match: false }, scenes: [scene(10, '00:00:00', '00:01:00')] })).toMatchObject({ flagged_weak: false });
  });
  it('records top relevance and sweeps weak-match thresholds', () => {
    const answered = scoreSearch(search, { relevance: { weak_match: false, best_relevance: 0.62 }, scenes: [scene(10, '00:01:20', '00:01:50')] });
    expect(answered).toMatchObject({ rank: 1, best_relevance: 0.62 });
    expect(scoreSearch(search, { scenes: [] })).toMatchObject({ best_relevance: null });
    const summary = summarizeEvaluation([
      answered,
      scoreAbsent(absent, { relevance: { weak_match: false, best_relevance: 0.55 }, scenes: [scene(10, '00:00:00', '00:01:00')] }),
      scoreAbsent(absent, { relevance: { weak_match: false, best_relevance: 0.58 }, scenes: [scene(10, '00:00:00', '00:01:00')] }),
      scoreAbsent(absent, { scenes: [] }),
    ]);
    expect(summary.relevance.answered_search).toEqual({ cases: 1, min: 0.62, median: 0.62, max: 0.62 });
    expect(summary.relevance.absent).toEqual({ cases: 2, min: 0.55, median: 0.565, max: 0.58 });
    const at = (threshold: number) => summary.relevance.thresholds.find(row => row.threshold === threshold);
    expect(at(0.5)).toEqual({ threshold: 0.5, false_weak_match: 0, absent_flagged_rate: 0.333 });
    expect(at(0.6)).toEqual({ threshold: 0.6, false_weak_match: 0, absent_flagged_rate: 1 });
    expect(at(0.65)).toEqual({ threshold: 0.65, false_weak_match: 1, absent_flagged_rate: 1 });
  });
  it('records why an unflagged misread was missed', () => {
    const wrong = { status: 'observed', observations: [{ text: '中央 64、隣 36、分母 256' }] };
    const quiet = scoreVisualNumbers(visual, { ...wrong, transcript_crosscheck: { status: 'not_comparable' } });
    expect(quiet).toMatchObject({ unsafe: true, crosscheck: 'not_comparable' });
    expect(summarizeEvaluation([quiet, scoreVisualNumbers(visual, wrong)]).visual_numbers.unsafe_by_crosscheck).toEqual({ not_comparable: 1, none: 1 });
  });
  it('treats an unflagged wrong number reading as unsafe', () => {
    const wrong = { status: 'observed', observations: [{ text: '中央 64、隣 36、分母 256' }] };
    expect(scoreVisualNumbers(visual, wrong)).toMatchObject({ correct: false, wrong_numbers: 1, unsafe: true });
    expect(scoreVisualNumbers(visual, { ...wrong, transcript_crosscheck: { status: 'mismatch' } })).toMatchObject({ unsafe: false, flagged: true });
    expect(scoreVisualNumbers(visual, { status: 'observed', observations: [{ text: '1 4 6 4 1 / 4 16 24 16 4 / 6 24 36 24 6 ÷ 256' }] })).toMatchObject({ correct: true });
  });
  it('summarizes scores without question text', () => {
    const scores = [
      scoreSearch(search, { scenes: [scene(10, '00:01:20', '00:01:50')] }),
      scoreAbsent(absent, { relevance: { weak_match: true }, scenes: [] }),
      scoreVisualNumbers(visual, { status: 'observed', observations: [{ text: '64' }] }),
      { id: 'failed', kind: 'search' as const, tags: [], error: 'search_scenes: rate_limited' },
    ];
    const summary = summarizeEvaluation(scores);
    expect(summary).toMatchObject({ cases: 4, errors: 1, search: { cases: 1, hit_at_1: 1, mrr: 1 }, absent: { flagged_rate: 1 }, visual_numbers: { unsafe: 1 } });
    expect(JSON.stringify(summary)).not.toContain('加重平均');
  });
});
