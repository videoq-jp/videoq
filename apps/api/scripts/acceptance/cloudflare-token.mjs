/** Acceptance tools require an explicitly supplied, single-header credential. */
export function cloudflareToken(env = process.env) {
 const token = env.CLOUDFLARE_API_TOKEN;
 if (typeof token !== 'string' || !token || /\s/.test(token) || [...token].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) {
  throw Error('CLOUDFLARE_API_TOKEN must be explicitly supplied without whitespace or control characters');
 }
 return token;
}
