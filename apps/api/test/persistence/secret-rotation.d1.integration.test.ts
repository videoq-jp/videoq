import { afterEach, describe, expect, it } from "vitest";
import { createD1Fixture } from "./d1-fixture";
import { decryptServerSecret, decryptUserSecret, encryptServerSecret, encryptUserSecret } from "../../src/lib/secret-encryption";
import { rotateStoredSecrets } from "../../src/lib/secret-rotation";
import { purpose as toolKeyPurpose } from "../../src/shared/lti-tool-keyring";

const oldKey = Buffer.alloc(32, 1).toString("base64url");
const newKey = Buffer.alloc(32, 2).toString("base64url");
const strangerKey = Buffer.alloc(32, 3).toString("base64url");
const oldEnv = { USER_SECRET_ENCRYPTION_KEY: oldKey };
const rotationEnv = { USER_SECRET_ENCRYPTION_KEY: newKey, USER_SECRET_ENCRYPTION_KEY_PREVIOUS: oldKey };
const newOnly = { USER_SECRET_ENCRYPTION_KEY: newKey };
const future = "2999-01-01T00:00:00.000Z";

let dispose: (() => Promise<void>) | undefined;
afterEach(async () => { await dispose?.(); dispose = undefined; });

async function seed() {
  const f = await createD1Fixture();
  dispose = f.dispose;
  const db = f.database;
  const run = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args).run();
  const user = (id: string, value: string | null) => run("INSERT INTO users(id,username,email,is_over_quota,used_ai_answers,used_processing_seconds,used_storage_bytes,searchapi_api_key_encrypted) VALUES (?,?,?,0,0,0,0,?)", id, id, `${id}@example.test`, value);
  const credential = (id: string, kind: string, payload: unknown) => run("INSERT INTO lti_credentials(id,kind,payload,expires_at) VALUES (?,?,?,?)", id, kind, typeof payload === "string" ? payload : JSON.stringify(payload), future);
  await user("u-old", await encryptUserSecret(oldEnv, "search-old"));
  await user("u-new", await encryptUserSecret(newOnly, "search-new"));
  await user("u-none", null);
  await user("u-stranger", await encryptUserSecret({ USER_SECRET_ENCRYPTION_KEY: strangerKey }, "lost"));
  await run("INSERT INTO lti_tool_keys(id,encrypted_key_ring) VALUES ('default',?)", await encryptServerSecret(oldEnv, '{"ring":1}', toolKeyPurpose));
  await credential("acct1", "classroom-account", { envelope: await encryptServerSecret(oldEnv, "account", "classroom-account:acct1") });
  await credential("sess1", "session", { transport: "classroom", scopeVideoIds: [3], classroom: { materialId: "m", accountEnvelope: await encryptServerSecret(oldEnv, "tok", "classroom-session:sess1") } });
  await credential("lti-sess", "session", { transport: "lti", scopeVideoIds: [] });
  await credential("tick1", "teaching-connect", { provider: "classroom", classroomProof: { accountEnvelope: await encryptServerSecret(oldEnv, "tok2", "teaching-classroom"), launch: {} } });
  await credential("tick-moodle", "teaching-connect", { provider: "moodle" });
  // Purpose bound to a different row id: AAD cannot be rebuilt from this row.
  await credential("acct-moved", "classroom-account", { envelope: await encryptServerSecret(oldEnv, "x", "classroom-account:other") });
  await credential("acct-broken", "classroom-account", { notEnvelope: true });
  return db;
}

describe("D1 user-secret key rotation", () => {
  it("dry-run reports counts and writes nothing", async () => {
    const db = await seed();
    const before = (await db.prepare("SELECT id, searchapi_api_key_encrypted AS v FROM users ORDER BY id").all()).results;
    const report = await rotateStoredSecrets(db, rotationEnv, { dryRun: true });
    expect(report.kinds["users.searchapi_api_key"]).toMatchObject({ scanned: 3, current: 1, previous: 1, rotated: 0, undecryptable: 1 });
    expect(report.kinds["lti_credentials.classroom_account"]).toMatchObject({ scanned: 3, previous: 1, undecryptable: 1, unrebuildable: 1 });
    expect(report.kinds["lti_credentials.classroom_session"]).toMatchObject({ scanned: 1, previous: 1 });
    expect(report.kinds["lti_credentials.teaching_classroom_proof"]).toMatchObject({ scanned: 1, previous: 1 });
    expect(report.kinds["lti_tool_keys.key_ring"]).toMatchObject({ scanned: 1, previous: 1 });
    expect(report.remainingPrevious).toBe(5);
    // Compare rows only: D1 meta (duration) varies between calls.
    expect((await db.prepare("SELECT id, searchapi_api_key_encrypted AS v FROM users ORDER BY id").all()).results).toEqual(before);
    expect(JSON.stringify(report)).not.toMatch(/search-old|v1\.|v2\./);
  });

  it("apply re-encrypts every rebuildable row to the current key and is idempotent", async () => {
    const db = await seed();
    const report = await rotateStoredSecrets(db, rotationEnv, { dryRun: false });
    expect(report.remainingPrevious).toBe(0);
    expect(Object.values(report.kinds).reduce((n, c) => n + c.rotated, 0)).toBe(5);

    const user = await db.prepare("SELECT searchapi_api_key_encrypted AS v FROM users WHERE id='u-old'").first<{ v: string }>();
    await expect(decryptUserSecret(newOnly, user!.v)).resolves.toBe("search-old");
    const ring = await db.prepare("SELECT encrypted_key_ring AS v FROM lti_tool_keys").first<{ v: string }>();
    await expect(decryptServerSecret(newOnly, ring!.v, toolKeyPurpose)).resolves.toBe('{"ring":1}');
    const payload = async (id: string) => JSON.parse((await db.prepare("SELECT payload FROM lti_credentials WHERE id=?").bind(id).first<{ payload: string }>())!.payload);
    await expect(decryptServerSecret(newOnly, (await payload("acct1")).envelope, "classroom-account:acct1")).resolves.toBe("account");
    const session = await payload("sess1");
    expect(session.scopeVideoIds).toEqual([3]);
    expect(session.classroom.materialId).toBe("m");
    await expect(decryptServerSecret(newOnly, session.classroom.accountEnvelope, "classroom-session:sess1")).resolves.toBe("tok");
    await expect(decryptServerSecret(newOnly, (await payload("tick1")).classroomProof.accountEnvelope, "teaching-classroom")).resolves.toBe("tok2");

    const again = await rotateStoredSecrets(db, rotationEnv, { dryRun: false });
    expect(Object.values(again.kinds).reduce((n, c) => n + c.rotated + c.previous, 0)).toBe(0);
    expect(again.remainingPrevious).toBe(0);
  });
});
