import type { Context } from "hono";
import type { PublicCourseFailure } from "@videoq/domain/public-course";
import type { PublicCourseState } from "../../features/public-courses/service";
import { publicCourseService } from "../../integrations/public-courses";
import { createPublicCourseRepository } from "../../persistence/factory";
import type { AppEnv } from "../../types/bindings";
import { requireUserId, rpcError, type HandlersFor } from "./shared";

export function publicCourseFailureJson(failure: PublicCourseFailure) {
  return "videoIds" in failure ? { code: failure.code, video_ids: failure.videoIds } : { code: failure.code };
}

function stateJson(state: PublicCourseState) {
  if (state.stage === "off") throw new Error("Public courses are off");
  return {
    stage: state.stage,
    public: state.public && {
      slug: state.public.slug, status: state.public.status, tier: state.public.tier, indexable: state.public.indexable,
      published_at: state.public.publishedAt, status_reason: state.public.statusReason,
    },
    failures: state.failures.map(publicCourseFailureJson),
  };
}

export function publicCourseHandlers(
  c: Context<AppEnv>,
  authenticatedUserId: string | null,
): HandlersFor<"publicCourses"> & Pick<HandlersFor<"admin">, "admin.setPublicPublisher" | "admin.publicPublisherStatus"> {
  const userId = () => requireUserId(authenticatedUserId);
  return {
    "publicCourses.status": async ({ courseId }) => {
      const result = await (await publicCourseService(c.env)).status(userId(), courseId);
      if ("notFound" in result) return rpcError("NOT_FOUND", "Course not found");
      return stateJson(result);
    },
    "publicCourses.publish": async ({ courseId, slug }) => {
      const result = await (await publicCourseService(c.env)).publish(userId(), courseId, slug);
      switch (result.kind) {
        case "not_found": return rpcError("NOT_FOUND", "Course not found");
        case "bad_request": return rpcError("BAD_REQUEST", result.message, { code: "INVALID_PUBLIC_SLUG" });
        case "conflict": return rpcError("CONFLICT", result.message, { code: "PUBLIC_SLUG_IN_USE" });
        case "suspended": return rpcError("FORBIDDEN", "This course was suspended by VideoQ.", { code: "PUBLIC_COURSE_SUSPENDED" });
        case "ineligible": return rpcError("PRECONDITION_FAILED", "The course does not meet the conditions for public courses.", {
          code: "PUBLIC_COURSE_INELIGIBLE", details: { failures: result.failures.map(publicCourseFailureJson) },
        });
        case "published": return stateJson(result.state);
      }
    },
    "publicCourses.unpublish": async ({ courseId }) => {
      const result = await (await publicCourseService(c.env)).unpublish(userId(), courseId);
      if ("notFound" in result) return rpcError("NOT_FOUND", "Course not found");
      return { success: true };
    },
    "admin.setPublicPublisher": async ({ id, allowed }) => {
      const repository = await createPublicCourseRepository(c.env);
      if (!await repository.setPublisher(id, allowed)) return rpcError("NOT_FOUND", "User not found");
      return { allowed };
    },
    "admin.publicPublisherStatus": async ({ id }) => ({ allowed: await (await createPublicCourseRepository(c.env)).isPublisher(id) }),
  };
}

/** Refuse adding videos that would make a published course ineligible (#2175). */
export async function guardPublicCourseVideos(c: Context<AppEnv>, userId: string, courseId: number, videoIds: number[]) {
  const refusal = await (await publicCourseService(c.env)).guardAddVideos(userId, courseId, videoIds);
  if (refusal) {
    rpcError("PRECONDITION_FAILED", "These videos cannot be added to a public course.", {
      code: "PUBLIC_COURSE_INELIGIBLE_VIDEO", details: { failures: refusal.publicCourseIneligible.map(publicCourseFailureJson) },
    });
  }
}
