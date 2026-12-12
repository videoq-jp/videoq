import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadRotationKeys, parseArgs } from "../scripts/d1-rotate-user-secrets";

const id = "587bd210-6d9d-4f32-abb7-a490013e65d3";
const base = ["--keys", "k.json", "--account-id", "a".repeat(32), "--database-name", "videoq-prod-db", "--database-id", id];

describe("d1-rotate-user-secrets arguments", () => {
  it("accepts dry-run and requires exact confirmation for apply", () => {
    expect(parseArgs(["--mode", "dry-run", ...base]).mode).toBe("dry-run");
    expect(() => parseArgs(["--mode", "apply", ...base])).toThrow("--confirm-database");
    expect(parseArgs(["--mode", "apply", ...base, "--confirm-database", id]).mode).toBe("apply");
    expect(() => parseArgs(["--mode", "write", ...base])).toThrow();
  });

  it("loads keys only from a private file and rejects identical or malformed keys", async () => {
    const dir = await mkdtemp(join(tmpdir(), "rotation-test-"));
    const a = Buffer.alloc(32, 1).toString("base64url"), b = Buffer.alloc(32, 2).toString("base64url");
    const file = join(dir, "keys.json");
    await writeFile(file, JSON.stringify({ current: b, previous: a }), { mode: 0o600 });
    expect(await loadRotationKeys(file)).toEqual({ USER_SECRET_ENCRYPTION_KEY: b, USER_SECRET_ENCRYPTION_KEY_PREVIOUS: a });
    const open = join(dir, "open.json");
    await writeFile(open, JSON.stringify({ current: b, previous: a }), { mode: 0o644 });
    await expect(loadRotationKeys(open)).rejects.toThrow("Private");
    const same = join(dir, "same.json");
    await writeFile(same, JSON.stringify({ current: a, previous: a }), { mode: 0o600 });
    await expect(loadRotationKeys(same)).rejects.toThrow("must differ");
    const bad = join(dir, "bad.json");
    await writeFile(bad, JSON.stringify({ current: "short", previous: a }), { mode: 0o600 });
    await expect(loadRotationKeys(bad)).rejects.toThrow("32 bytes");
  });
});
