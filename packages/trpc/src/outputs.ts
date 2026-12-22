import { qaOutputSchemas } from './qa';
import { publicCoursesOutputSchemas } from './public-courses';
import { z } from "zod";
import type { inputSchemas } from "./inputs";
import * as models from "./model-schemas";
import { videoListItemSchema, videoSchema } from "./schema";

const successSchema = z.object({ success: z.literal(true) });
const jobSchema = z.object({ job_id: z.string() });
const urlSchema = z.object({ url: z.string() });
const messageSchema = z.object({ message: z.string() });
const addedItemsSchema = messageSchema.extend({ added_count: z.number(), skipped_count: z.number() });

/** Runtime output validation and handler output types share this definition. */
const recoveryHash=z.string().regex(/^[a-f0-9]{64}$/);
const recoveryInspection=z.object({target:z.string(),fingerprint:recoveryHash,inspection:recoveryHash,workflowId:recoveryHash,status:z.enum(['errored','terminated']),payloadHash:recoveryHash,sourceHash:recoveryHash.nullable(),artifacts:z.array(z.object({key_hash:recoveryHash,content_hash:recoveryHash})),ledger:z.object({job_type:z.string(),payload_sha256:recoveryHash,status:z.string(),attempts:z.number(),lease_until:z.string().nullable()}).nullable()});
export const outputSchemas = {
  'admin.inspectSearchRecovery': recoveryInspection,
  'admin.restartSearchWorkflow': z.object({auditId:z.string(),workflowId:recoveryHash,inspection:recoveryHash,outcome:z.literal('restart_accepted')}),
  ...qaOutputSchemas,
  ...publicCoursesOutputSchemas,
  "account.me": models.userSchema,
  "account.integrationApiKeys": z.array(z.object({
    id: z.string(), config_id: z.string(), name: z.string(),
    access_level: z.enum(["all", "read_only"]), prefix: z.string(),
    last_used_at: z.string().nullable(), created_at: z.string(),
  })),
  "account.connectedApps": z.array(z.object({
    id: z.string(), client_id: z.string(), client_name: z.string(),
    scope: z.string(), issued_at: z.string().nullable(),
  })),
  "account.searchApiKeyStatus": z.object({ has_api_key: z.boolean() }),
  "account.youtubeImportStatus": z.discriminatedUnion("funding", [
    z.object({ funding: z.literal("user") }),
    z.object({
      funding: z.literal("operator"),
      used: z.number().int().nonnegative(),
      /** null: no personal limit (administrators, hand-set allowances). */
      limit: z.number().int().nonnegative().nullable(),
      period_start: z.string(),
    }),
  ]),
  "account.saveSearchApiKey": successSchema,
  "account.deleteSearchApiKey": successSchema,

  "admin.createUser": z.object({ id: z.string(), username: z.string(), email: z.email(), activation_url: z.url() }),
  "admin.resetAccess": z.object({ activation_url: z.url() }),
  "admin.listUsers": models.pageSchema(models.adminUserSchema),
  "admin.getUser": models.adminUserSchema,
  "admin.patchQuota": models.adminUserSchema,
  "admin.patchUsage": models.adminUserSchema,
  "admin.patchFlags": models.adminUserSchema,
  "admin.deleteUser": jobSchema,
  "admin.reindexAll": jobSchema,

  "billing.plans": z.array(models.billingPlanSchema),
  "billing.checkout": urlSchema,
  "billing.portal": urlSchema,

  "chat.conversations": z.object({ items: z.array(models.conversationSummarySchema), hasMore: z.boolean() }),
  "chat.conversation": models.conversationSchema,
  "chat.deleteConversation": successSchema,
  "chat.send": models.chatMessageSchema,
  "chat.feedback": z.object({ chat_log_id: z.number(), feedback: models.chatFeedbackSchema, reason: models.chatFeedbackReasonSchema.nullable() }),
  "chat.history": models.pageSchema(models.chatHistoryItemSchema),
  "chat.resetHistory": successSchema,
  "chat.analytics": models.chatAnalyticsSchema,

  "videos.list": models.pageSchema(videoListItemSchema),
  "videos.statusCounts": models.videoStatusCountsSchema,
  "videos.get": videoSchema,
  "videos.requestUpload": models.uploadRequestResponseSchema,
  "videos.confirmUpload": videoSchema,
  "videos.uploadPartUrl": z.object({ upload_url: z.string() }),
  "videos.completeMultipartUpload": videoSchema,
  "videos.abortUpload": z.object({ success: z.boolean() }),
  "videos.createYoutube": videoSchema,
  "videos.update": videoSchema,
  "videos.retryYoutube": videoSchema,
  "videos.delete": successSchema,

  "courses.list": models.pageSchema(models.courseListItemSchema),
  "courses.get": models.courseSchema,
  "courses.shared": models.courseSchema,
  "courses.create": models.courseListItemSchema,
  "courses.update": models.courseSchema,
  "courses.delete": successSchema,
  "courses.reorder": z.object({ courseIds: z.array(z.number()) }),
  "courses.createShare": messageSchema.extend({ share_slug: z.string() }),
  "courses.deleteShare": successSchema,

  "courseMemberships.invite": z.object({ results: z.array(models.courseInviteRecipientResultSchema) }),
  "courseMemberships.participants": models.courseParticipantsSchema,
  "courseMemberships.preview": models.courseInvitationPreviewSchema,
  "courseMemberships.accept": z.object({ course_id: z.number(), status: z.literal("accepted") }),
  "courseMemberships.decline": z.object({ status: z.literal("declined") }),
  "courseMemberships.resend": z.object({ delivery_status: models.courseInvitationDeliveryStatusSchema, invitation_url: z.url().optional() }),
  "courseMemberships.revoke": successSchema,
  "courseMemberships.removeMember": successSchema,
  "courseMemberships.leave": successSchema,

  "memberships.addTags": addedItemsSchema,
  "memberships.removeTag": messageSchema,
  "memberships.reorderVideos": messageSchema,
  "memberships.addVideos": addedItemsSchema,
  "memberships.addVideo": messageSchema.extend({ id: z.number(), reused: z.boolean() }),
  "memberships.removeVideo": successSchema,

  "tags.list": models.pageSchema(models.tagSchema),
  "tags.get": models.tagDetailSchema,
  "tags.create": models.tagSchema,
  "tags.update": models.tagSchema,
  "tags.delete": successSchema,

} satisfies Record<keyof typeof inputSchemas, z.ZodType>;
