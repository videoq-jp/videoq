import { describe, it, expect, beforeEach, vi } from "vitest";
import { mediaRoutes } from "../src/features/media/routes";
import { isSafeMediaPath } from "../src/repositories/media-repository";
import { THROTTLE_RATES } from "../src/lib/rate-limit";

import {
  executeFakePgQuery,
  type PgQueryInput,
  type QueryCall,
  type MatchableSql,
} from "./helpers/pg-fake";

const calls: QueryCall[] = [];
let rowsFor: (sql: MatchableSql, args: unknown[]) => Record<string, unknown>[];

vi.mock("pg", () => {
  class FakeClient {
    async connect() {}
    async end() {}
    async query(sqlOrConfig: unknown, args: unknown[] = []) {
      return executeFakePgQuery({
        calls,
        sqlOrConfig: sqlOrConfig as PgQueryInput,
        args,
        rowsFor,
      });
    }
  }
  return { default: { Client: FakeClient } };
});

const SECRET = "test-jwt-secret-media";
const bucketStore = new Map<string, Uint8Array>();

const ENV = {
  ENVIRONMENT: "development",
  AUTH_JWT_SECRET: SECRET,
  HYPERDRIVE: { connectionString: "postgres://fake/db" },
  VIDEO_BUCKET: {
    async get(key: string) {
      const data = bucketStore.get(key);
      if (!data) return null;
      return {
        body: data,
        size: data.byteLength,
        httpEtag: '"etag"',
        writeHttpMetadata(headers: Headers) {
          headers.set("Content-Type", "video/mp4");
          headers.set("Content-Length", String(data.byteLength));
        },
      };
    },
  },
} as unknown as Record<string, unknown>;

beforeEach(() => {
  calls.length = 0;
  bucketStore.clear();
  rowsFor = () => [];
});

describe("isSafeMediaPath", () => {
  it("rejects traversal and absolute paths", () => {
    expect(isSafeMediaPath("videos/a.mp4")).toBe(true);
    expect(isSafeMediaPath("../secret")).toBe(false);
    expect(isSafeMediaPath("/etc/passwd")).toBe(false);
    expect(isSafeMediaPath("videos/../../../etc/passwd")).toBe(false);
  });
});

describe("GET /*", () => {
  it("401 without credentials", async () => {
    const res = await mediaRoutes.request("/videos/a.mp4", {}, ENV);
    expect(res.status).toBe(401);
  });

  it("404 on path traversal even when authenticated", async () => {
    const res = await mediaRoutes.request(
      "/../secret",
      { headers: { "X-VideoQ-Test-User-Id": "00000000-0000-4000-8000-000000000005" } },
      ENV,
    );
    expect(res.status).toBe(404);
  });

  it("streams owned object from R2", async () => {
    bucketStore.set("media/videos/a.mp4", new TextEncoder().encode("mp4data"));
    rowsFor = (sql) => {
      if (sql.includes("videos") && sql.includes("file")) return [{ id: 9 }];
      if (sql.includes("videos") && sql.includes("user_id")) return [{ id: 9 }];
      return [];
    };
    const res = await mediaRoutes.request(
      "/videos/a.mp4",
      { headers: { "X-VideoQ-Test-User-Id": "00000000-0000-4000-8000-000000000005" } },
      ENV,
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("mp4data");
  });

  it("streams a course video for an accepted course member", async () => {
    bucketStore.set("media/videos/member.mp4", new TextEncoder().encode("member-data"));
    rowsFor = (sql) => {
      if (sql.includes("videos") && sql.includes("file")) return [{ id: 12 }];
      if (sql.includes("video_course_memberships")) return [{ id: 12 }];
      return [];
    };

    const res = await mediaRoutes.request(
      "/videos/member.mp4",
      { headers: { "X-VideoQ-Test-User-Id": "00000000-0000-4000-8000-000000000006" } },
      ENV,
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("member-data");
  });

  it("allows share_slug when video is in the shared course", async () => {
    bucketStore.set("media/videos/a.mp4", new TextEncoder().encode("x"));
    rowsFor = (sql) => {
      if (sql.includes("video_courses") && sql.includes("share_slug")) {
        return [{ allowed: true }];
      }
      if (sql.includes("videos") && sql.includes("file")) return [{ id: 9 }];
      if (sql.includes("video_course_members")) return [{ id: 1 }];
      return [];
    };
    const res = await mediaRoutes.request(
      "/videos/a.mp4?share_slug=abc",
      {},
      ENV,
    );
    expect(res.status).toBe(200);
  });
});

describe("共有スラッグの総当り", () => {
  it("解決に失敗した試行は IP 単位で絞る（正規の視聴は絞らない）", async () => {
    const { limit } = THROTTLE_RATES.share_slug_probe_ip;
    const probe = () =>
      mediaRoutes.request(
        "/nope/missing.mp4?share_slug=guess-me",
        { headers: { "CF-Connecting-IP": "9.9.9.9" } },
        ENV,
      );

    for (let i = 0; i < limit; i++) {
      expect((await probe()).status).toBe(401);
    }
    expect((await probe()).status).toBe(429);
  });
});

describe("共有スラッグの存在確認オラクル", () => {
  const slugExists = (sql: MatchableSql) =>
    sql.includes("video_courses") && sql.includes("share_slug") ? [{ allowed: false, slug_exists: true, id: 10 }] : [];

  it("スラッグが実在しても動画がコース外なら、不明なスラッグと同じ 401 になる（404 で区別させない）", async () => {
    const request = (slug: string) =>
      mediaRoutes.request(`/videos/not-in-course.mp4?share_slug=${slug}`, { headers: { "CF-Connecting-IP": "8.8.8.8" } }, ENV);
    rowsFor = () => [];
    const unknown = await request("unknown-slug");
    rowsFor = slugExists;
    const known = await request("known-slug");
    expect(unknown.status).toBe(401);
    expect(known.status).toBe(unknown.status);
  });

  it("制限を超えた後も、実在するスラッグだけが 404 のまま通ることはない", async () => {
    const { limit } = THROTTLE_RATES.share_slug_probe_ip;
    const request = (slug: string) =>
      mediaRoutes.request(`/videos/not-in-course.mp4?share_slug=${slug}`, { headers: { "CF-Connecting-IP": "7.7.7.7" } }, ENV);
    rowsFor = () => [];
    for (let i = 0; i < limit; i++) await request(`guess-${i}`);
    expect((await request("guess-over")).status).toBe(429);
    rowsFor = slugExists;
    expect((await request("known-slug")).status).toBe(429);
  });

  it("共有スラッグなしの未認証要求は、従来どおり認証を求める", async () => {
    expect((await mediaRoutes.request("/videos/a.mp4", {}, ENV)).status).toBe(401);
  });
});
