import type { Context } from "hono";
import type { PublicCourseFailure } from "@videoq/domain/public-course";
import type { PublicCourseState } from "../../features/public-courses/service";
import { publicCourseModerationService, publicCourseService } from "../../integrations/public-courses";
import { clientIp, enforceThrottles } from "../../lib/rate-limit";
import type { PublicCourseReport } from "../../persistence/contracts/public-course-moderation";
import { createPublicCourseMetricsRepository, createPublicCourseRepository } from "../../persistence/factory";
import { publicCourseIndexingEnabled, publicCourseStage, youtubeChannelVerificationExpiresAt, youtubeChannelVerifiedSince } from "@videoq/domain/public-course";
import { features } from "../../lib/deployment";
import { youtubeOAuthConfigured } from "../../features/youtube-channels/oauth";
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
): HandlersFor<"publicCourses"> & Pick<HandlersFor<"admin">, PublicCourseAdminProcedure> & Pick<HandlersFor<"account">, YoutubeChannelProcedure> {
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
    "publicCourses.report": async input => {
      await throttleReports(c);
      const result = await (await publicCourseModerationService(c.env)).report(input);
      if ("notFound" in result) return rpcError("NOT_FOUND", "Public course not found");
      return { success: true };
    },
    "publicCourses.requestChannelOptOut": async input => {
      await throttleReports(c);
      const result = await (await publicCourseModerationService(c.env)).requestOptOut(input);
      if ("invalidChannel" in result) return rpcError("BAD_REQUEST", "Enter a channel ID (UC...) or a youtube.com/channel/ URL.", { code: "INVALID_CHANNEL" });
      return { success: true };
    },
    "admin.publicCourseReports": async ({ status }) =>
      (await (await publicCourseModerationService(c.env)).reports({ status, limit: 200 })).map(reportJson),
    "admin.actOnPublicCourseReport": async ({ id, action, note }) => {
      const result = await (await publicCourseModerationService(c.env)).act(id, action, note);
      if ("notFound" in result) return rpcError("NOT_FOUND", "Report not found");
      return reportJson(result.report);
    },
    "admin.channelOptOuts": async () => (await (await publicCourseModerationService(c.env)).optOuts(200)).map(row => ({
      channel_id: row.channelId, requested_at: row.requestedAt, verified: row.verified, verified_at: row.verifiedAt,
      contact_email: row.contactEmail, note: row.note,
    })),
    "admin.verifyChannelOptOut": async ({ channelId, verified }) => {
      const result = await (await publicCourseModerationService(c.env)).verifyOptOut(channelId, verified);
      if ("notFound" in result) return rpcError("NOT_FOUND", "Opt-out request not found");
      return result;
    },
    "account.youtubeChannels": async () => {
      const uid = userId();
      const repository = await createPublicCourseRepository(c.env);
      const channels = await repository.verifiedChannels(uid, youtubeChannelVerifiedSince(new Date()));
      const optOuts = new Set((await (await publicCourseModerationService(c.env)).optOuts(1000)).filter(row => row.verified).map(row => row.channelId));
      return {
        available: await youtubeOAuthConfigured(c.env),
        channels: channels.map(channel => ({
          channel_id: channel.channelId, verified_at: channel.verifiedAt,
          expires_at: youtubeChannelVerificationExpiresAt(channel.verifiedAt), opted_out: optOuts.has(channel.channelId),
        })),
      };
    },
    "account.removeYoutubeChannel": async ({ channelId }) => {
      const uid = userId();
      if (!await (await createPublicCourseRepository(c.env)).removeVerifiedChannel(uid, channelId)) return rpcError("NOT_FOUND", "Channel not found");
      await (await publicCourseService(c.env)).refreshOwnerCourses(uid);
      return { success: true };
    },
    "account.optOutYoutubeChannel": async ({ channelId }) => {
      // Ownership was proven through OAuth, so the opt-out takes effect immediately (#2179).
      const uid = userId();
      const owned = (await (await createPublicCourseRepository(c.env)).verifiedChannels(uid, youtubeChannelVerifiedSince(new Date()))).some(channel => channel.channelId === channelId);
      if (!owned) return rpcError("NOT_FOUND", "Channel not found");
      const moderation = await publicCourseModerationService(c.env);
      await moderation.requestOptOut({ channel: channelId, contactEmail: "", note: "Verified through YouTube OAuth" });
      const result = await moderation.verifyOptOut(channelId, true);
      return { unpublished: "notFound" in result ? 0 : result.unpublished };
    },
    "admin.publicCourseMetrics": async ({ days }) => {
      const since = new Date(Date.now() - days * 86_400_000).toISOString();
      const metrics = await (await createPublicCourseMetricsRepository(c.env)).metrics(since);
      return {
        stage: features(c.env).youtube ? publicCourseStage(c.env.PUBLIC_COURSES_STAGE) : "off",
        indexing: publicCourseIndexingEnabled(c.env.PUBLIC_COURSES_INDEXING),
        since,
        courses: {
          published: metrics.courses.published, owner_unpublished: metrics.courses.ownerUnpublished, suspended: metrics.courses.suspended,
          owner_verified: metrics.courses.ownerVerified, third_party: metrics.courses.thirdParty, indexable: metrics.courses.indexable,
        },
        publishers: metrics.publishers,
        answers: metrics.answers,
        imports: metrics.imports,
        reports: metrics.reports,
        opt_outs: metrics.optOuts,
      };
    },
    "admin.setPublicPublisher": async ({ id, allowed }) => {
      const repository = await createPublicCourseRepository(c.env);
      if (!await repository.setPublisher(id, allowed)) return rpcError("NOT_FOUND", "User not found");
      return { allowed };
    },
    "admin.publicPublisherStatus": async ({ id }) => ({ allowed: await (await createPublicCourseRepository(c.env)).isPublisher(id) }),
  };
}

export type YoutubeChannelProcedure = "account.youtubeChannels" | "account.removeYoutubeChannel" | "account.optOutYoutubeChannel";

export type PublicCourseAdminProcedure = "admin.setPublicPublisher" | "admin.publicPublisherStatus" | "admin.publicCourseMetrics" | "admin.publicCourseReports"
  | "admin.actOnPublicCourseReport" | "admin.channelOptOuts" | "admin.verifyChannelOptOut";

/** The deadline of the seven-day inquiry period (Act on Countermeasures art. 3(2)(ii)). */
const INQUIRY_DAYS = 7;
function reportJson(report: PublicCourseReport) {
  return {
    id: report.id, course_id: report.courseId, slug: report.slug, course_status: report.courseStatus, kind: report.kind,
    details: report.details, reporter_email: report.reporterEmail, rights_holder: report.rightsHolder, status: report.status,
    created_at: report.createdAt, inquiry_sent_at: report.inquirySentAt,
    inquiry_deadline: report.inquirySentAt ? new Date(new Date(report.inquirySentAt).getTime() + INQUIRY_DAYS * 86_400_000).toISOString() : null,
    resolved_at: report.resolvedAt, resolution_note: report.resolutionNote,
  };
}

async function throttleReports(c: Context<AppEnv>) {
  const denied = await enforceThrottles(c.env, [{ scope: "public_report_ip", ident: clientIp(c) }]);
  if (denied) rpcError("TOO_MANY_REQUESTS", `Request was throttled. Expected available in ${denied.retryAfterSec} seconds.`, { appCode: "LIMIT_EXCEEDED" });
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
