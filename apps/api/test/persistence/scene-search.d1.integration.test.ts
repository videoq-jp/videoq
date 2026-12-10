import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Vectorize } from "@cloudflare/workers-types";
import { createD1SceneSearchRepository } from "../../src/persistence/d1/scene-search";
import { createD1Fixture } from "./d1-fixture";

const query = vi.fn();
const embedding = Array.from({ length: 1536 }, () => 0.1);
let fixture: Awaited<ReturnType<typeof createD1Fixture>>;
beforeAll(async () => {
  fixture = await createD1Fixture();
  for (const id of ["owner", "other", "inactive"]) {
    await fixture.database.prepare(`INSERT INTO users
      (id, username, email, is_over_quota, used_ai_answers, used_processing_seconds, used_storage_bytes, banned)
      VALUES (?, ?, ?, 0, 0, 0, 0, ?)`)
      .bind(id, id, `${id}@example.test`, id === "inactive" ? 1 : 0).run();
  }
  for (const [id, userId, status] of [[1, "owner", "completed"], [2, "other", "completed"], [3, "owner", "completed"], [4, "inactive", "completed"], [5, "owner", "processing"]]) {
    await fixture.database.prepare(`INSERT INTO videos
      (id,user_id,title,file,description,uploaded_at,transcript,status,error_message,source_type,source_url,youtube_video_id)
      VALUES (?, ?, ?, '', '', '2026-11-13T00:00:00.000Z', '', ?, '', 'upload', '', '')`)
      .bind(id, userId, `Title ${id}`, status).run();
    await fixture.database.prepare(`INSERT INTO scenes
      (id,video_id,content,start_time,end_time,dimensions,revision) VALUES (?, ?, ?, '00:01', '00:02', 1536, 'r1')`)
      .bind(`scene-${id}`, id, `D1 authoritative content ${id}`).run();
  }
});
afterAll(async () => { await fixture?.dispose(); });
const repository = () => createD1SceneSearchRepository(fixture.database, { query } as unknown as Vectorize, 1536);
const match = (id: string, revision = "r1", score = 0.9) => ({
  id, score, metadata: { scene_id: id, revision, text: "untrusted index text", user_id: "owner", video_id: 1 },
});

describe("D1 + LangChain Vectorize scene search", () => {
  it("revalidates owner, selection, revision, existence and visibility against D1", async () => {
    query.mockResolvedValue({ matches: [
      match("scene-2"), match("scene-3"), match("missing"), match("scene-5"),
      match("scene-1", "obsolete", 1),
    ] });
    expect(await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [1, 2, 5], limit: 20 })).toEqual([]);
    query.mockResolvedValue({ matches: [match("scene-1")] });
    expect(await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [1], limit: 20 })).toEqual([{
      content: "D1 authoritative content 1", videoId: 1, videoTitle: "Title 1", startTime: "00:01", endTime: "00:02", evidenceType: "transcript", relevance: 0.9,
    }]);
    query.mockResolvedValue({ matches: [match("scene-4")] });
    expect(await repository().search({ queryEmbedding: embedding, userId: "inactive", videoIds: [4], limit: 20 })).toEqual([]);
  });
  it("keeps all 50 provider candidates before authoritative D1 filtering", async () => {
    query.mockReset();
    const candidates = [...Array.from({ length: 49 }, (_, i) => match(`untrusted-${i}`, "r1", 1)), match("scene-1", "r1", 0.5)];
    query.mockImplementation(async (_vector, options) => ({ matches: candidates.slice(0, options.topK) }));
    expect((await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [1], limit: 20 })).map(hit => hit.videoId)).toEqual([1]);
    expect(query).toHaveBeenCalledWith(embedding, expect.objectContaining({ topK: 50, returnMetadata: "all", returnValues: false }));
  });
  it("splits large selections within filter limits and merges cosine scores", async () => {
    query.mockClear();
    query.mockResolvedValue({ matches: [match("scene-3", "r1", 0.8), match("scene-1", "r1", 0.9)] });
    const hits = await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: Array.from({ length: 1000 }, (_, i) => i + 1), limit: 1 });
    expect(hits.map(hit => hit.videoId)).toEqual([1]);
    expect(query.mock.calls.length).toBeGreaterThan(1);
    for (const [, options] of query.mock.calls) {
      expect(new TextEncoder().encode(JSON.stringify(options.filter)).length).toBeLessThan(2048);
      expect(options.filter.video_id.$in.length).toBeLessThanOrEqual(100);
      expect(options.filter.user_id).toBe("owner");
      expect(options.returnMetadata).toBe("all");
      expect(options.returnValues).toBe(false);
    }
  });
  it("keeps every current-768 selection and tenant fence under provider count and normalized-byte limits", async () => {
    const userId = '所有者"\\' + '語'.repeat(30);
    const selected = [...Array.from({ length: 1000 }, (_, i) => i + 1), ...Array.from({ length: 160 }, (_, i) => Number.MAX_SAFE_INTEGER - i)];
    const observed: number[] = [];
    const provider = { query: vi.fn((_vector, options) => {
      const filter = options.filter;
      const ids = filter.video_id.$in as number[];
      // Reproduce real service40029/count and40001/normalized-size boundaries.
      expect(ids.length).toBeLessThanOrEqual(100);
      expect(filter.user_id).toBe(userId);
      const owner = JSON.stringify(userId).replace(/[^\x20-\x7e]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
      const normalized = `{"user_id": ${owner}, "video_id": {"$in": [${ids.map(id => `${id}.0`).join(", ")}]}}`;
      expect(new TextEncoder().encode(normalized).length).toBeLessThan(1536);
      observed.push(...ids);
      return Promise.resolve({ matches: [] });
    }) } as unknown as Vectorize;
    const current = createD1SceneSearchRepository(fixture.database, provider, 768);
    expect(await current.search({ queryEmbedding: Array.from({ length: 768 }, () => .1), userId, videoIds: [...selected, selected[0]], limit: 20 })).toEqual([]);
    expect(observed).toEqual(selected);
    expect(new Set(observed).size).toBe(selected.length);
  });
  it.each([100, 101, 125])("searches all %i selected videos within the provider's list limit", async (count) => {
    query.mockReset();
    const selected = [1, ...Array.from({ length: count - 2 }, (_, i) => i + 6), 3];
    query.mockImplementation(async (_vector, options) => {
      const ids: number[] = options.filter.video_id.$in;
      if (ids.length > 100) throw new Error("When using $in and $nin filter clauses, the length of the filter list must not exceed 100");
      return { matches: [
        ...(ids.includes(1) ? [match("scene-1", "r1", 0.8)] : []),
        ...(ids.includes(3) ? [match("scene-3", "r1", 0.9)] : []),
      ] };
    });
    try {
      const hits = await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: selected, limit: 1 });
      expect(hits.map(hit => hit.videoId)).toEqual([3]);
      expect(query).toHaveBeenCalledTimes(Math.ceil(count / 100));
      expect(query.mock.calls.flatMap(([, options]) => options.filter.video_id.$in)).toEqual(selected);
      for (const [, options] of query.mock.calls) expect(options.filter.user_id).toBe("owner");
    } finally {
      query.mockReset();
    }
  });
  it("rejects invalid dimensions and limits before querying, and skips empty selections", async () => {
    query.mockClear();
    await expect(repository().search({ queryEmbedding: [1], userId: "owner", videoIds: [1], limit: 20 })).rejects.toThrow("Invalid query embedding");
    await expect(repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [1], limit: 51 })).rejects.toThrow("Search limit");
    expect(await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [], limit: 20 })).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });
  it("treats SQL/filter-looking owner and scene IDs as literal data", async () => {
    query.mockClear();
    query.mockResolvedValue({ matches: [
      match("scene-1'), ('scene-2"), match("scene-1' OR 1=1 --"), match("scene-1"), match("scene-2"),
    ] });
    const injection = "owner' OR 1=1 --";
    expect(await repository().search({ queryEmbedding: embedding, userId: injection, videoIds: [1, 2], limit: 20 })).toEqual([]);
    expect(query.mock.calls[0][1].filter).toEqual({ user_id: injection, video_id: { $in: [1, 2] } });
    expect(await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [1, 2], limit: 20 }))
      .toMatchObject([{ videoId: 1, content: "D1 authoritative content 1" }]);
    expect(await fixture.database.prepare("SELECT count(*) FROM scenes").first("count(*)")).toBe(5);
  });
  it("rejects foreign-owner hits even when their forged metadata claims the requesting owner", async () => {
    query.mockResolvedValue({ matches: [match("scene-1"), match("scene-2")] });
    const hits = await repository().search({ queryEmbedding: embedding, userId: "other", videoIds: [1, 2], limit: 20 });
    expect(hits).toEqual([{
      content: "D1 authoritative content 2", videoId: 2, videoTitle: "Title 2", startTime: "00:01", endTime: "00:02", evidenceType: "transcript", relevance: 0.9,
    }]);
  });
  it("does not accept a physical vector ID forged through metadata", async () => {
    query.mockResolvedValue({ matches: [{
      ...match("forged-physical-vector"), metadata: { ...match("scene-1").metadata, vector_id: "scene-1" },
    }] });
    expect(await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [1], limit: 20 })).toEqual([]);
  });
  it("ranks equal scores stably and deduplicates repeated provider results", async () => {
    query.mockResolvedValue({matches:[match('scene-3','r1',0.9),match('scene-1','r1',0.9),match('scene-3','r1',0.8)]});
    expect((await repository().search({queryEmbedding:embedding,userId:'owner',videoIds:[1,3],limit:20})).map(hit=>hit.videoId)).toEqual([1,3]);
  });
  it("accepts only the current physical vector identity", async () => {
    await fixture.database.prepare("UPDATE scenes SET vector_id='current-physical' WHERE id='scene-1'").run();
    try {
      query.mockResolvedValue({matches:[{id:'old-physical',score:1,metadata:{scene_id:'scene-1',revision:'r1',vector_id:'current-physical'}}]});
      expect(await repository().search({queryEmbedding:embedding,userId:'owner',videoIds:[1],limit:20})).toEqual([]);
      query.mockResolvedValue({matches:[{id:'current-physical',score:1,metadata:{scene_id:'scene-1',revision:'r1'}}]});
      expect(await repository().search({queryEmbedding:embedding,userId:'owner',videoIds:[1],limit:20})).toMatchObject([{videoId:1}]);
    } finally { await fixture.database.prepare("UPDATE scenes SET vector_id=NULL WHERE id='scene-1'").run(); }
  });
  it("hydrates current revision after the provider returns", async () => {
    query.mockImplementationOnce(async()=>{
      await fixture.database.prepare("UPDATE scenes SET revision='r2' WHERE id='scene-1'").run();
      return {matches:[match('scene-1','r1')]};
    });
    try { expect(await repository().search({queryEmbedding:embedding,userId:'owner',videoIds:[1],limit:20})).toEqual([]); }
    finally { await fixture.database.prepare("UPDATE scenes SET revision='r1' WHERE id='scene-1'").run(); }
  });
  it("preserves search-specific ban and legacy activity behavior", async () => {
    query.mockResolvedValue({matches:[match('scene-1')]});
    const search=()=>repository().search({queryEmbedding:embedding,userId:'owner',videoIds:[1],limit:20});
    try {
      await fixture.database.prepare("UPDATE users SET is_active=0 WHERE id='owner'").run();expect(await search()).toHaveLength(1);
      await fixture.database.prepare("UPDATE users SET banned=1,ban_expires='2099-01-01' WHERE id='owner'").run();expect(await search()).toEqual([]);
      await fixture.database.prepare("UPDATE users SET ban_expires='2000-01-01' WHERE id='owner'").run();expect(await search()).toHaveLength(1);
      await fixture.database.prepare("UPDATE users SET ban_expires='invalid' WHERE id='owner'").run();expect(await search()).toEqual([]);
      await fixture.database.prepare("UPDATE users SET banned=NULL WHERE id='owner'").run();expect(await search()).toHaveLength(1);
    } finally { await fixture.database.prepare("UPDATE users SET is_active=1,banned=0,ban_expires=NULL WHERE id='owner'").run(); }
  });
  it("checks account visibility after the vector provider responds", async () => {
    query.mockImplementationOnce(async () => {
      await fixture.database.prepare("UPDATE users SET deactivated_at=? WHERE id=?").bind("2026-11-15T00:00:00.000Z", "owner").run();
      return { matches: [match("scene-1")] };
    });
    try {
      expect(await repository().search({ queryEmbedding: embedding, userId: "owner", videoIds: [1], limit: 20 })).toEqual([]);
    } finally {
      await fixture.database.prepare("UPDATE users SET deactivated_at=NULL WHERE id=?").bind("owner").run();
    }
  });
});
