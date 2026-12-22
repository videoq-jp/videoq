import { createMiddleware } from "hono/factory";
import { toErrorBody } from "../shared/errors";
import type { AppEnv } from "../types/bindings";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cookie 認証で状態を変える経路（tRPC / 動画 / チャット）の CSRF 多層防御。
 *
 * SameSite=Lax と JSON の Content-Type だけに頼らず、ブラウザが付ける Origin と
 * Sec-Fetch-Site をサーバーでも検証する。
 * - Origin がある: 自身のオリジンか `CORS_ALLOW_ORIGIN` の許可リストに一致する場合のみ通す
 *   （`Origin: null` は拒否）。
 * - Origin がない: Sec-Fetch-Site が cross-site なら拒否。ヘッダがない非ブラウザは通す。
 * - Authorization / X-API-Key を明示した要求は、ブラウザが自動送信できないため対象外。
 */
export const csrfOriginCheck = createMiddleware<AppEnv>(async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) return next();
  if (c.req.header("authorization") || c.req.header("x-api-key")) return next();

  const origin = c.req.header("origin");
  if (origin !== undefined) {
    const allowed = new Set(
      (c.env.CORS_ALLOW_ORIGIN ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    );
    allowed.add(new URL(c.req.url).origin);
    if (!allowed.has(origin)) return forbidden(c);
    return next();
  }

  if (c.req.header("sec-fetch-site") === "cross-site") return forbidden(c);
  return next();
});

function forbidden(c: { json: (body: unknown, status: 403) => Response }) {
  return c.json(toErrorBody("FORBIDDEN", "Cross-site requests are not allowed."), 403);
}
