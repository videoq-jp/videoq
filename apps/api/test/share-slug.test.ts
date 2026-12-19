import { describe, it, expect } from "vitest";
import {
  normalizeShareSlug,
  normalizeNewShareSlug,
  generateShareSlug,
  NEW_SLUG_TOO_SHORT_MESSAGE,
  INVALID_SLUG_MESSAGE,
  RESERVED_SLUG_MESSAGE,
} from "../src/lib/share-slug";

// 公開slugの正規化契約を固定する。
describe("normalizeShareSlug", () => {
  it("strips + lowercases valid slug", () => {
    expect(normalizeShareSlug("  MyLink  ")).toEqual({ slug: "mylink" });
    expect(normalizeShareSlug("Good-Slug-1")).toEqual({ slug: "good-slug-1" });
    expect(normalizeShareSlug("foo")).toEqual({ slug: "foo" });
  });
  it("rejects too short / too long", () => {
    expect(normalizeShareSlug("ab")).toEqual({ error: INVALID_SLUG_MESSAGE });
    expect(normalizeShareSlug("x".repeat(65))).toEqual({ error: INVALID_SLUG_MESSAGE });
  });
  it("rejects double hyphen, underscores, leading/trailing hyphen", () => {
    expect(normalizeShareSlug("a--b")).toEqual({ error: INVALID_SLUG_MESSAGE });
    expect(normalizeShareSlug("bad_slug")).toEqual({ error: INVALID_SLUG_MESSAGE });
    expect(normalizeShareSlug("-abc")).toEqual({ error: INVALID_SLUG_MESSAGE });
    expect(normalizeShareSlug("abc-")).toEqual({ error: INVALID_SLUG_MESSAGE });
  });
  it("rejects reserved slugs", () => {
    expect(normalizeShareSlug("share")).toEqual({ error: RESERVED_SLUG_MESSAGE });
    expect(normalizeShareSlug("admin")).toEqual({ error: RESERVED_SLUG_MESSAGE });
  });
});

describe("normalizeNewShareSlug / generateShareSlug", () => {
  it("新規設定は 12 文字以上を求め、既存の短いスラッグの参照は 3 文字から有効のまま", () => {
    expect(normalizeShareSlug("abc")).toEqual({ slug: "abc" });
    expect(normalizeNewShareSlug("abc")).toEqual({ error: NEW_SLUG_TOO_SHORT_MESSAGE });
    expect(normalizeNewShareSlug("a".repeat(11))).toEqual({ error: NEW_SLUG_TOO_SHORT_MESSAGE });
    expect(normalizeNewShareSlug("  My-Course-Link-1  ")).toEqual({ slug: "my-course-link-1" });
    expect(normalizeNewShareSlug("bad_slug_value_long")).toEqual({ error: INVALID_SLUG_MESSAGE });
  });
  it("生成したスラッグは、検証を通り、毎回異なる", () => {
    const slugs = new Set(Array.from({ length: 50 }, generateShareSlug));
    expect(slugs.size).toBe(50);
    for (const slug of slugs) expect(normalizeNewShareSlug(slug)).toEqual({ slug });
  });
});
