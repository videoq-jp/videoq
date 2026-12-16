/**
 * VideoQ の共有スラッグを正規化・検証する。
 * strip + lower → 空/長さ(3-64)/`--`/パターン/予約語 を検査。
 */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RESERVED_SLUGS = new Set([
  "about",
  "admin",
  "api",
  "help",
  "login",
  "settings",
  "share",
  "signup",
]);

export const INVALID_SLUG_MESSAGE =
  "Share link must be 3-64 chars of lowercase letters, numbers, or hyphens";
export const RESERVED_SLUG_MESSAGE = "This share link is reserved";
export const SLUG_ALREADY_EXISTS_MESSAGE = "This share link is already in use";

export function normalizeShareSlug(
  raw: string,
): { slug: string } | { error: string } {
  const n = raw.trim().toLowerCase();
  if (n.length < 3 || n.length > 64 || !SLUG_PATTERN.test(n)) {
    return { error: INVALID_SLUG_MESSAGE };
  }
  if (RESERVED_SLUGS.has(n)) return { error: RESERVED_SLUG_MESSAGE };
  return { slug: n };
}

/**
 * 共有スラッグは「知っていれば閲覧できる」公開トークンでもあるため、推測されにくい長さを新規設定に求める。
 * 既存の短いスラッグは参照（`normalizeShareSlug`）では有効なまま残し、新規作成と変更にだけ適用する。
 */
export const MIN_NEW_SLUG_LENGTH = 12;
export const NEW_SLUG_TOO_SHORT_MESSAGE =
  `Share link must be ${MIN_NEW_SLUG_LENGTH}-64 chars of lowercase letters, numbers, or hyphens`;

export function normalizeNewShareSlug(
  raw: string,
): { slug: string } | { error: string } {
  const normalized = normalizeShareSlug(raw);
  if ("error" in normalized) return normalized;
  if (normalized.slug.length < MIN_NEW_SLUG_LENGTH) return { error: NEW_SLUG_TOO_SHORT_MESSAGE };
  return normalized;
}

/** 80bit の乱数から作る 16 文字のスラッグ（32 種の文字で、剰余バイアスなし）。 */
export function generateShareSlug(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  const webCrypto = (globalThis as unknown as { crypto: { getRandomValues(array: Uint8Array): Uint8Array } }).crypto;
  const bytes = webCrypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => alphabet[byte & 31]).join("");
}
