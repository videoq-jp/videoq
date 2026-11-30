import { appendFile, readFile } from 'node:fs/promises';

// In-memory synthetic Q&A, enabled only by the local browser harness flag.
export function createQaFixture({ logPath, controlPath }) {
  const questions = [], replies = new Map(), held = new Map();
  const log = event => appendFile(logPath, JSON.stringify(event) + '\n');
  const ownerOf = request => request.headers.get('cookie')?.includes('better-auth.session_token=admin') ? 'admin'
    : request.headers.get('cookie')?.includes('better-auth.session_token=member') ? 'member' : 'visitor';
  const view = (item, owner) => ({ ...item, canEdit: item.owner === owner, canDelete: item.owner === owner });
  return { async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__fixture/held-qa') {
      const entry = held.get(url.searchParams.get('case'));
      if (request.method === 'POST' && entry?.release) entry.release();
      return Response.json(entry ? { id: entry.id, phase: entry.phase, owner: entry.owner, procedure: entry.procedure } : null);
    }
    if (!url.pathname.startsWith('/api/trpc/qa.')) return null;
    const names = url.pathname.slice('/api/trpc/'.length).split(',');
    if (names.some(name => !name.startsWith('qa.'))) throw new Error('Mixed fixture batch unsupported');
    const inputs = request.method === 'POST' ? await request.json() : JSON.parse(url.searchParams.get('input') ?? '{}');
    const owner = ownerOf(request);
    const results = [];
    for (const [index, name] of names.entries()) {
      const input = inputs[index] ?? {};
      await log({ kind: 'qa-request', owner, procedure: name, input });
      if (input.courseId !== 42 || !input.shareSlug) throw new Error('Expected synthetic shared course 42');
      let result;
      if (name === 'qa.list') result = { items: questions.map(q => view(q, owner)), total: questions.length, canPost: owner !== 'visitor', canModerate: false, canVote: owner !== 'visitor' };
      else if (name === 'qa.get') {
        const question = questions.find(q => q.id === input.questionId);
        if (!question) throw new Error('Unknown synthetic question');
        result = { question: view(question, owner), replies: (replies.get(question.id) ?? []).map(r => view(r, owner)), replyTotal: question.replyCount, canPost: owner !== 'visitor', canModerate: false, canVote: owner !== 'visitor' };
      } else {
        if (owner === 'visitor') throw new Error('Visitor write forbidden');
        const date = '2026-11-30T00:00:00.000Z';
        const author = { name: `Fixture ${owner}`, instructor: false };
        if (name === 'qa.ask') {
          const id = `11111111-1111-4111-8111-${String(questions.length + 1).padStart(12, '0')}`;
          questions.push({ id, title: input.title, body: input.body, videoId: input.videoId, videoTitle: '計測用の講義動画', author, owner, createdAt: date, updatedAt: date, featured: false, replyCount: 0, votes: 0, voted: false });
          result = { id };
        } else if (name === 'qa.reply') {
          const question = questions.find(q => q.id === input.questionId);
          if (!question) throw new Error('Unknown synthetic question');
          const rows = replies.get(question.id) ?? [];
          const id = `22222222-2222-4222-8222-${String(rows.length + 1).padStart(12, '0')}`;
          rows.push({ id, body: input.body, owner, author, createdAt: date, updatedAt: date });
          replies.set(question.id, rows); question.replyCount = rows.length; result = { id };
        } else throw new Error(`Unsupported synthetic write ${name}`);
        await log({ kind: 'qa-committed', owner, procedure: name, result });
      }
      // A held read snapshots its result before delivery, without claiming a write commit.
      const control = controlPath ? JSON.parse(await readFile(controlPath, 'utf8')) : {};
      const config = control.holdQa;
      if (config?.procedure === name && !held.has(config.id)) {
        const entry = { id: config.id, phase: name === 'qa.list' || name === 'qa.get' ? 'ready' : 'committed', owner, procedure: name };
        held.set(config.id, entry);
        if (entry.phase === 'ready') await log({ kind: 'qa-read-ready', id: entry.id, owner, procedure: name });
        await new Promise(resolve => {
          const timer = setTimeout(() => { entry.phase = 'expired'; resolve(); }, 120000);
          entry.release = () => { clearTimeout(timer); entry.phase = 'released'; resolve(); };
        });
        await log({ kind: 'qa-response', id: entry.id, phase: entry.phase, owner, procedure: name });
      }
      results.push({ result: { data: result } });
    }
    return Response.json(results);
  } };
}
