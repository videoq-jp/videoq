/**
 * OAuth クライアントは未認証の動的登録で作られ、名前は登録者が自由に付けられる。
 * 名前だけを信用させないために、認可後に戻る先（redirect_uri）のホストを併記する。
 */
export function consentDestination(redirectUri: string | null): string | null {
  if (!redirectUri) return null;
  try {
    const url = new URL(redirectUri);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.host;
    // Native app schemes such as com.example.app://callback have no meaningful host.
    return `${url.protocol}//`;
  } catch {
    return null;
  }
}
