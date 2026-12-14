import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { SceneCollector } from '../src/features/chat/evidence-registry';
import { answerSchemaForSources } from '../src/lib/chat-citations';
import { AnswerContentStream } from '../src/features/chat/answer-content-stream';

const historical = Array.from({ length: 171 }, (_, index) => ({
  id: index + 1, video_id: 569, title: 'TypeScript',
  start_time: `00:${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')},000`,
  end_time: `00:${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')},500`,
}));
const gpt = { videoId: 84, videoTitle: 'GPT', startTime: '00:00:00,359', endTime: '00:01:00,840', content: 'GPT means Generative Pre-trained Transformer.' };
const answer = (sourceIds: number[]) => ({ segments: [{ text: 'GPT is a language model.', sourceIds }] });

describe('request-local citation candidates', () => {
  it('keeps historical identities without making restored metadata citable', () => {
    const collector = new SceneCollector([569, 84]);
    collector.restore(historical);
    expect(collector.sources).toHaveLength(171);
    expect(collector.currentSources).toEqual([]);
    expect(collector.add(gpt)).toBe(172);
    expect(collector.currentSources.map(source => source.id)).toEqual([172]);
    expect(collector.savedSources).toHaveLength(172);
  });

  it('rejects historical IDs that collide with current video IDs', () => {
    const collector = new SceneCollector([569, 84, 93]);
    collector.restore(historical);
    const first = collector.add(gpt);
    const second = collector.add({ ...gpt, videoId: 93, videoTitle: 'GPT-3' });
    const schema = answerSchemaForSources(collector.currentSources);
    expect(schema.safeParse(answer([84, 93, first, second])).success).toBe(false);
    expect(schema.safeParse(answer([first, second])).success).toBe(true);
    expect(schema.safeParse(answer([999])).success).toBe(false);
    const json = z.toJSONSchema(schema);
    expect(json.properties?.segments.items.properties.sourceIds.items.enum).toEqual([first, second]);
  });

  it('never streams the colliding links, even before final validation', () => {
    const collector = new SceneCollector([569, 84, 93]);
    collector.restore(historical);
    const first = collector.add(gpt);
    const second = collector.add({ ...gpt, videoId: 93 });
    const parser = new AnswerContentStream();
    const parts = parser.push(JSON.stringify(answer([84, 93, first, second])), collector.currentSources);
    expect(parts.filter(part => part.type === 'citation').map(part => part.sourceId)).toEqual([first, second]);
  });

  it('re-enables refetched historical evidence with its original ID', () => {
    const collector = new SceneCollector([569]);
    collector.restore(historical);
    const source = historical[83];
    expect(collector.add({ videoId: source.video_id, videoTitle: source.title, startTime: source.start_time,
      endTime: source.end_time, content: 'Refetched evidence.' })).toBe(84);
    expect(collector.currentSources.map(source => source.id)).toEqual([84]);
    expect(answerSchemaForSources(collector.currentSources).safeParse(answer([84])).success).toBe(true);
  });

  it('does not admit unauthorized or whitespace-only evidence', () => {
    const collector = new SceneCollector([84]);
    collector.add({ ...gpt, content: ' \n ' });
    collector.add({ ...gpt, videoId: 999 });
    expect(collector.currentSources).toEqual([]);
  });

  it('allows only empty citation arrays without evidence', () => {
    const schema = answerSchemaForSources([]);
    expect(schema.safeParse(answer([])).success).toBe(true);
    expect(schema.safeParse(answer([84])).success).toBe(false);
    expect(z.toJSONSchema(schema).properties?.segments.items.properties.sourceIds.maxItems).toBe(0);
  });
});
