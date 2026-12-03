/** Acceptance tools require an explicitly supplied, single-header credential. */
export function cloudflareToken(env = process.env) {
 const token = env.CLOUDFLARE_API_TOKEN;
 if (typeof token !== 'string' || !token || /[\s\x00-\x1f\x7f]/.test(token)) {
  throw Error('CLOUDFLARE_API_TOKEN must be explicitly supplied without whitespace or control characters');
 }
 return token;
}
