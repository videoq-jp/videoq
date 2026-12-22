import { Hono } from "hono";
import { resolveAuth, sessionMethod } from "../../middleware/auth";
import { toErrorBody } from "../../shared/errors";
import {
  clientIp,
  enforceThrottles,
  throttledResponse,
} from "../../lib/rate-limit";
import type { AppEnv } from "../../types/bindings";
import * as mediaService from "./service";

/**
 * Protected media streaming (`GET /api/media/*`).
 * Wildcard のため classic 登録。認可・Range 応答は service。
 */
export const mediaRoutes = new Hono<AppEnv>();

mediaRoutes.get("/*", async (c) => {
  const result = await resolveAuth(c, [sessionMethod]);
  if (result.kind === "rate_limited") {
    return c.json(toErrorBody("RATE_LIMITED", result.message), 429, { "Retry-After": String(result.retryAfterSec) });
  }
  if (result.kind === "invalid") {
    return c.json(toErrorBody("UNAUTHORIZED", result.message), 401);
  }
  if (result.kind === "forbidden") {
    return c.json(toErrorBody("FORBIDDEN", result.message), 403);
  }
  // An explicit share link selects the course scope, including for signed-in
  // visitors. Invalid/rejected credentials above still cannot fall back to it.
  const shareSlug = c.req.query("share_slug") || c.req.query("share_token");
  if (result.kind !== "ok" && !shareSlug) {
    return c.json(
      toErrorBody("UNAUTHORIZED", "Authentication credentials were not provided."),
      401,
    );
  }

  const path = mediaService.mediaPathFromUrl(new URL(c.req.url).pathname);
  const authz = await mediaService.authorizeMediaPath(c.env, path, {
    userId: c.var.userId,
    shareSlug,
  });
  // 共有スラッグで来た要求は、スラッグ不一致も「スラッグは正しいが動画が無い／コース外」も
  // 同じ 401 にし、失敗として同じ枠で絞る。404 と 401 の差を、未認証で叩けるスラッグ存在判定の
  // オラクルにしないため（存在するスラッグだけが制限を受けず 404 を返し続けていた）。
  // 正規の視聴（認可に成功する要求）は絞らない。
  if ("invalidShare" in authz || (shareSlug && "notFound" in authz)) {
    const denied = await enforceThrottles(c.env, [
      { scope: "share_slug_probe_ip", ident: clientIp(c) },
    ]);
    if (denied) return throttledResponse(c, denied);
    return c.json(
      toErrorBody("UNAUTHORIZED", "Authentication credentials were not provided."),
      401,
    );
  }
  if (shareSlug) {
    c.set("authVia", "share");
  }
  if ("notFound" in authz) return c.body(null, 404);

  if (c.env.VIDEO_BUCKET) try {
    const res = await mediaService.buildR2MediaResponse(
      c.env.VIDEO_BUCKET,
      authz.objectKey,
      path,
      c.req.header("Range"),
      c.req.raw.headers,
    );
    if (res) return res;
  } catch {
    /* fall through to signed URL */
  }

  const url = await mediaService.fallbackRedirectUrl(c.env, path);
  if (!url) return c.body(null, 404);
  return c.redirect(url, 302);
});
