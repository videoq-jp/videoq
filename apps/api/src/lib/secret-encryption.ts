import type { Bindings } from "../types/bindings";

function decodeBase64Url(value: string): Uint8Array {
  let b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const binary = atob(b64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encodeBase64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function hasSecretEncryptionKey(env: Partial<Pick<Bindings, "USER_SECRET_ENCRYPTION_KEY">>): boolean {
  try {
    return typeof env.USER_SECRET_ENCRYPTION_KEY === "string"
      && /^[A-Za-z0-9_-]+={0,2}$/.test(env.USER_SECRET_ENCRYPTION_KEY.trim())
      && decodeBase64Url(env.USER_SECRET_ENCRYPTION_KEY.trim()).length === 32;
  } catch { return false; }
}

type KeyEnv = Pick<Bindings, "USER_SECRET_ENCRYPTION_KEY"> & Partial<Pick<Bindings, "USER_SECRET_ENCRYPTION_KEY_PREVIOUS">>;

async function importKey(value: string, name: string, usages: ("encrypt" | "decrypt")[]): Promise<CryptoKey> {
  const bytes = decodeBase64Url(value.trim());
  if (bytes.length !== 32) {
    throw new Error(`${name} must contain 32 base64url bytes`);
  }
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, usages);
}

async function encryptionKey(env: KeyEnv): Promise<CryptoKey> {
  return importKey(env.USER_SECRET_ENCRYPTION_KEY, "USER_SECRET_ENCRYPTION_KEY", ["encrypt"]);
}

export type SecretKeySlot = "current" | "previous";

/** Decryption keys in trial order: current first, then the optional rotation predecessor. */
async function* decryptionKeys(env: KeyEnv): AsyncGenerator<[SecretKeySlot, CryptoKey]> {
  yield ["current", await importKey(env.USER_SECRET_ENCRYPTION_KEY, "USER_SECRET_ENCRYPTION_KEY", ["decrypt"])];
  const previous = env.USER_SECRET_ENCRYPTION_KEY_PREVIOUS?.trim();
  if (previous) yield ["previous", await importKey(previous, "USER_SECRET_ENCRYPTION_KEY_PREVIOUS", ["decrypt"])];
}

function parseEnvelope(envelope: string, version: "v1" | "v2"): { nonce: Uint8Array; ciphertext: Uint8Array } {
  const parts = envelope.split(".");
  if (parts.length !== 3 || parts[0] !== version || !parts.slice(1).every(value => /^[A-Za-z0-9_-]+$/.test(value))) throw new Error();
  const nonce = decodeBase64Url(parts[1]);
  if (nonce.length !== 12) throw new Error();
  return { nonce, ciphertext: decodeBase64Url(parts[2]) };
}

/**
 * Decrypt with the current key, falling back to USER_SECRET_ENCRYPTION_KEY_PREVIOUS.
 * `purpose` is the AES-GCM additional data (v2) or null for v1 user envelopes.
 */
export async function decryptWithKeySlot(env: KeyEnv, envelope: string, purpose: string | null): Promise<{ plaintext: string; slot: SecretKeySlot }> {
  const { nonce, ciphertext } = parseEnvelope(envelope, purpose === null ? "v1" : "v2");
  const params = purpose === null ? { name: "AES-GCM", iv: nonce } : { name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(purpose) };
  for await (const [slot, key] of decryptionKeys(env)) {
    let plaintext: ArrayBuffer;
    try { plaintext = await crypto.subtle.decrypt(params, key, ciphertext); } catch { continue; }
    return { plaintext: new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(plaintext), slot };
  }
  throw new Error();
}

/** Server-owned values use authenticated purpose binding; v1 user envelopes stay unchanged. */
export async function encryptServerSecret(env: KeyEnv, plaintext: string, purpose: string): Promise<string> {
  if (!purpose) throw new Error("A server-secret purpose is required");
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(purpose) },
    await encryptionKey(env), new TextEncoder().encode(plaintext),
  ));
  return `v2.${encodeBase64Url(nonce)}.${encodeBase64Url(ciphertext)}`;
}

export async function decryptServerSecret(env: KeyEnv, envelope: string, purpose: string): Promise<string> {
  try {
    if (!purpose) throw new Error();
    return (await decryptWithKeySlot(env, envelope, purpose)).plaintext;
  } catch { throw new Error("Server secret could not be decrypted"); }
}

/** `v1.<nonce>.<ciphertext+tag>` AES-256-GCM envelope. */
export async function encryptUserSecret(
  env: KeyEnv,
  plaintext: string,
): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce },
      await encryptionKey(env),
      new TextEncoder().encode(plaintext),
    ),
  );
  return `v1.${encodeBase64Url(nonce)}.${encodeBase64Url(ciphertext)}`;
}

/** Internal counterpart of encryptUserSecret; do not return its result to clients. */
export async function decryptUserSecret(env: KeyEnv, envelope: string): Promise<string> {
  try { return (await decryptWithKeySlot(env, envelope, null)).plaintext; }
  catch { throw new Error('User secret could not be decrypted'); }
}
