/**
 * Re-encrypts every stored USER_SECRET_ENCRYPTION_KEY ciphertext from the
 * rotation predecessor (USER_SECRET_ENCRYPTION_KEY_PREVIOUS) to the current key.
 *
 * Writes use RETURNING rather than meta.changes, which also counts trigger writes.
 * Idempotent: rows already readable with the current key are left untouched,
 * and every write is a compare-and-swap on the exact ciphertext that was read.
 * Only counts are returned; plaintext and ciphertext never leave this module.
 */
import { decryptWithKeySlot, encryptServerSecret, encryptUserSecret } from "./secret-encryption";
import { purpose as toolKeyPurpose } from "../shared/lti-tool-keyring";
import type { Bindings } from "../types/bindings";

export type RotationKeyEnv = Pick<Bindings, "USER_SECRET_ENCRYPTION_KEY"> & Partial<Pick<Bindings, "USER_SECRET_ENCRYPTION_KEY_PREVIOUS">>;

/** Minimal D1 surface; `D1Database` satisfies it. */
export interface RotationDatabase {
  prepare(query: string): { bind(...values: unknown[]): { all<T>(): Promise<{ results: T[] }> } };
}

export const ROTATION_KINDS = [
  "users.searchapi_api_key",
  "lti_tool_keys.key_ring",
  "lti_credentials.classroom_account",
  "lti_credentials.classroom_session",
  "lti_credentials.teaching_classroom_proof",
] as const;
export type RotationKind = typeof ROTATION_KINDS[number];

export type RotationCounts = {
  /** Rows inspected that carry (or should carry) a ciphertext. */
  scanned: number;
  /** Already readable with the current key. */
  current: number;
  /** Readable only with the previous key (dry-run: would be re-encrypted). */
  previous: number;
  /** Re-encrypted to the current key in this run. */
  rotated: number;
  /** Row changed concurrently; rerun to pick it up. */
  conflicted: number;
  /** Ciphertext readable with neither key. */
  undecryptable: number;
  /** AAD/purpose or ciphertext location could not be rebuilt from the row. */
  unrebuildable: number;
};

export type RotationReport = { dryRun: boolean; previousKeyConfigured: boolean; kinds: Record<RotationKind, RotationCounts>;
  /** Rows that still need the previous key after this run (dry-run: before). */
  remainingPrevious: number };

const PAGE = 200;
const empty = (): RotationCounts => ({ scanned: 0, current: 0, previous: 0, rotated: 0, conflicted: 0, undecryptable: 0, unrebuildable: 0 });

type Located = { ciphertext: string; purpose: string | null; path: string | null } | null;

async function page<T extends { id: string }>(db: RotationDatabase, sql: string, after: string): Promise<T[]> {
  return (await db.prepare(sql).bind(after, PAGE).all<T>()).results;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Locate the ciphertext and rebuild its AAD for one lti_credentials row; null when it cannot be rebuilt. */
export function locateCredential(kind: string, id: string, payloadText: string): { rotationKind: RotationKind; located: Located } | null {
  const rotationKind: RotationKind | null = kind === "classroom-account" ? "lti_credentials.classroom_account"
    : kind === "session" ? "lti_credentials.classroom_session"
      : kind === "teaching-connect" ? "lti_credentials.teaching_classroom_proof" : null;
  if (!rotationKind) return null;
  let payload: Record<string, unknown> | null;
  try { payload = record(JSON.parse(payloadText)); } catch { return { rotationKind, located: null }; }
  if (!payload) return { rotationKind, located: null };
  if (kind === "classroom-account") {
    return { rotationKind, located: typeof payload.envelope === "string" && id
      ? { ciphertext: payload.envelope, purpose: `classroom-account:${id}`, path: "$.envelope" } : null };
  }
  if (kind === "session") {
    // LTI (non-Classroom) sessions hold no ciphertext; they are not part of the rotation.
    if (payload.transport !== "classroom" && payload.classroom === undefined) return null;
    const classroom = record(payload.classroom);
    return { rotationKind, located: classroom && typeof classroom.accountEnvelope === "string" && id
      ? { ciphertext: classroom.accountEnvelope, purpose: `classroom-session:${id}`, path: "$.classroom.accountEnvelope" } : null };
  }
  if (payload.classroomProof === undefined) return null; // Moodle tickets carry no ciphertext.
  const proof = record(payload.classroomProof);
  return { rotationKind, located: proof && typeof proof.accountEnvelope === "string"
    ? { ciphertext: proof.accountEnvelope, purpose: "teaching-classroom", path: "$.classroomProof.accountEnvelope" } : null };
}

export async function rotateStoredSecrets(db: RotationDatabase, env: RotationKeyEnv, options: { dryRun: boolean }): Promise<RotationReport> {
  const kinds = Object.fromEntries(ROTATION_KINDS.map(kind => [kind, empty()])) as Record<RotationKind, RotationCounts>;

  /** Classify one ciphertext and, outside dry-run, swap it to the current key via `write`. */
  async function handle(kind: RotationKind, located: Located, write: (fresh: string) => Promise<number>) {
    const counts = kinds[kind];
    counts.scanned++;
    if (!located) { counts.unrebuildable++; return; }
    let slot: "current" | "previous", plaintext: string;
    try { ({ slot, plaintext } = await decryptWithKeySlot(env, located.ciphertext, located.purpose)); }
    catch { counts.undecryptable++; return; }
    if (slot === "current") { counts.current++; return; }
    counts.previous++;
    if (options.dryRun) return;
    const fresh = located.purpose === null ? await encryptUserSecret(env, plaintext) : await encryptServerSecret(env, plaintext, located.purpose);
    if (await write(fresh) === 1) counts.rotated++; else counts.conflicted++;
  }

  for (let after = ""; ;) {
    const rows = await page<{ id: string; value: string }>(db,
      "SELECT id, searchapi_api_key_encrypted AS value FROM users WHERE searchapi_api_key_encrypted IS NOT NULL AND searchapi_api_key_encrypted <> '' AND id > ? ORDER BY id LIMIT ?", after);
    for (const row of rows) {
      await handle("users.searchapi_api_key", { ciphertext: row.value, purpose: null, path: null }, async fresh =>
        (await db.prepare("UPDATE users SET searchapi_api_key_encrypted = ? WHERE id = ? AND searchapi_api_key_encrypted = ? RETURNING 1 AS ok").bind(fresh, row.id, row.value).all()).results.length);
    }
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].id;
  }

  for (let after = ""; ;) {
    const rows = await page<{ id: string; value: string }>(db,
      "SELECT id, encrypted_key_ring AS value FROM lti_tool_keys WHERE id > ? ORDER BY id LIMIT ?", after);
    for (const row of rows) {
      await handle("lti_tool_keys.key_ring", { ciphertext: row.value, purpose: toolKeyPurpose, path: null }, async fresh =>
        (await db.prepare("UPDATE lti_tool_keys SET encrypted_key_ring = ? WHERE id = ? AND encrypted_key_ring = ? RETURNING 1 AS ok").bind(fresh, row.id, row.value).all()).results.length);
    }
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].id;
  }

  for (let after = ""; ;) {
    const rows = await page<{ id: string; kind: string; payload: string }>(db,
      "SELECT id, kind, payload FROM lti_credentials WHERE kind IN ('classroom-account','session','teaching-connect') AND id > ? ORDER BY id LIMIT ?", after);
    for (const row of rows) {
      const found = locateCredential(row.kind, row.id, row.payload);
      if (!found) continue;
      const { located } = found;
      await handle(found.rotationKind, located, async fresh =>
        (await db.prepare("UPDATE lti_credentials SET payload = json_set(payload, ?, ?) WHERE id = ? AND kind = ? AND json_extract(payload, ?) = ? RETURNING 1 AS ok")
          .bind(located!.path, fresh, row.id, row.kind, located!.path, located!.ciphertext).all()).results.length);
    }
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].id;
  }

  const remainingPrevious = Object.values(kinds).reduce((sum, c) => sum + c.previous - c.rotated, 0);
  return { dryRun: options.dryRun, previousKeyConfigured: Boolean(env.USER_SECRET_ENCRYPTION_KEY_PREVIOUS?.trim()), kinds, remainingPrevious };
}
