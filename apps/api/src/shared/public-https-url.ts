import { isIP } from "node:net";

/**
 * LMS 連携の外向き通信（Moodle の API / JWKS）で許可する宛先の方針。
 *
 * 利用者が登録した URL をサーバーが取得するため、内部ネットワークへ向く先を拒否する（SSRF 対策）。
 * 許可するのは、標準ポート（443）の https で、公開 DNS 名に限る。
 * - IP リテラル、localhost、ドットのない名前、内部向けの名前（.local / .internal など）は拒否
 * - 資格情報つき、非標準ポートは拒否
 */
const INTERNAL_SUFFIXES = [
  ".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".corp", ".localdomain", ".home.arpa", ".test", ".invalid",
];

export function isPublicHttpsUrl(value: string): boolean {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  // WHATWG URL がプライベート表記（10.1 や 0x7f.1 など）を数値に正規化しても、IP リテラルとして検出できる。
  if (!host || host.startsWith("[") || isIP(host) !== 0) return false;
  if (/^[0-9.]+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return false;
  if (!host.includes(".")) return false;
  if (host === "localhost" || INTERNAL_SUFFIXES.some(suffix => host.endsWith(suffix))) return false;
  return true;
}

export function assertPublicHttpsUrl(value: string): void {
  if (!isPublicHttpsUrl(value)) throw new Error("LMS endpoint must be a public HTTPS URL on port 443");
}

export function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) return isPrivateAddress(mapped[1]);
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19))
      || a >= 224;
  }
  if (isIP(ip) === 6) return ip === "::" || ip === "::1" || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || ip.startsWith("ff");
  return true;
}

export type DestinationResolver = (hostname: string) => Promise<string[]>;
type Resolver = DestinationResolver;

let overrideResolver: Resolver | null | undefined;
/** テスト用: 名前解決を差し替える。`undefined` で既定（Node では実際に解決）に戻す。 */
export function setDestinationResolverForTests(resolver: Resolver | null | undefined): void { overrideResolver = resolver; }

/** Node 実行時だけ、名前解決後の IP も確認する（DNS rebinding・内部 IP を指す公開名の対策）。 */
async function nodeResolver(): Promise<Resolver | null> {
  if (typeof process === "undefined" || !process.versions?.node) return null;
  if (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") return null;
  try {
    const dns = await import(/* @vite-ignore */ "node:dns/promises");
    return async hostname => (await dns.lookup(hostname, { all: true })).map(entry => entry.address);
  } catch { return null; }
}

export async function assertPublicDestination(value: string, resolver?: Resolver | null): Promise<void> {
  assertPublicHttpsUrl(value);
  const resolve = resolver !== undefined ? resolver : overrideResolver !== undefined ? overrideResolver : await nodeResolver();
  if (!resolve) return;
  const addresses = await resolve(new URL(value).hostname);
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new Error("LMS endpoint resolves to a non-public address");
}
