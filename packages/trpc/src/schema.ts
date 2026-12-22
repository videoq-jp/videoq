import { z } from "zod";
import { textValueFailure } from '@videoq/domain/text-value';

export const CHAT_MAX_MESSAGES = 100;
export const CHAT_MAX_MESSAGE_CHARS = 16_000;
export const CHAT_MAX_TOTAL_CHARS = 64_000;
/** Includes JSON framing and worst-case UTF-8/escaping overhead. */
export const CHAT_REQUEST_MAX_BYTES = 512 * 1024;
export { TRPC_MAX_BATCH_SIZE } from './transport-limits';

export { parseResourceId } from './resource-id';

/** JSON and SSE chat requests use the same optional course selection. */
export const chatCourseIdSchema = z.number().int().positive().nullable().optional();

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z
    .string()
    .trim()
    .min(1)
    .max(CHAT_MAX_MESSAGE_CHARS, `Message must be at most ${CHAT_MAX_MESSAGE_CHARS} characters`)
    .superRefine((value, context) => {
      const error = textValueFailure(value);
      if (error) context.addIssue({ code: 'custom', message: error });
    }),
});

/**
 * Q&A accepts recent conversation turns followed by the latest user question.
 */
export const chatMessagesSchema = z
  .array(chatMessageSchema)
  .min(1)
  .max(CHAT_MAX_MESSAGES, `At most ${CHAT_MAX_MESSAGES} messages are allowed`)
  .superRefine((messages, ctx) => {
    const totalChars = messages.reduce(
      (total, message) => total + message.content.length,
      0,
    );
    if (totalChars > CHAT_MAX_TOTAL_CHARS) {
      ctx.addIssue({
        code: "custom",
        message: `Message content must total at most ${CHAT_MAX_TOTAL_CHARS} characters`,
      });
    }
  });

import { TAG_COLORS } from "./tag-policy";
export { TAG_COLORS } from "./tag-policy";

export const tagColorSchema = z.enum(TAG_COLORS);
export type TagColor = z.infer<typeof tagColorSchema>;

export const VIDEO_STATUSES = [
  "uploading",
  "pending",
  "processing",
  "indexing",
  "completed",
  "error",
] as const;

export const VIDEO_SOURCE_TYPES = ["uploaded", "youtube"] as const;

export const videoStatusSchema = z.enum(VIDEO_STATUSES);
export const videoSourceTypeSchema = z.enum(VIDEO_SOURCE_TYPES);

export const videoTagSchema = z.object({
  id: z.number(),
  name: z.string(),
  color: z.string(),
});

export const visualProcessingSchema = z.object({
  status: z.enum(["processing", "ready", "error"]),
  completed_chunks: z.number().int().nonnegative(),
  total_chunks: z.number().int().positive(),
});

export const videoListItemSchema = z.object({
  id: z.number(),
  file: z.string().nullable(),
  source_type: videoSourceTypeSchema,
  source_url: z.string().nullable().optional(),
  youtube_video_id: z.string().nullable().optional(),
  youtube_embed_url: z.string().nullable().optional(),
  youtube_made_for_kids: z.boolean().nullable().optional(),
  title: z.string(),
  description: z.string(),
  uploaded_at: z.string(),
  status: videoStatusSchema,
  visual_processing: visualProcessingSchema.nullable().optional(),
  tags: z.array(videoTagSchema).optional(),
});

export const youtubeDescriptionImportSchema = z.enum(['imported', 'empty', 'unavailable', 'too_large']);

export const videoSchema = videoListItemSchema.extend({
  user: z.string().optional(),
  youtube_description_import: youtubeDescriptionImportSchema.optional(),
  transcript: z.string().nullable().optional(),
  error_message: z.string().nullable().optional(),
  youtube_recovery: z.object({
    automatic_retry_pending: z.boolean().nullable(),
    automatic_attempts: z.number().int().nonnegative(),
    manual_attempts_remaining: z.number().int().min(0).max(5),
    manual_retry_available_at: z.number().int().nonnegative().nullable(),
  }).optional(),
});
