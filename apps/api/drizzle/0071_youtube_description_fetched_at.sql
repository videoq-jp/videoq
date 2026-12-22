ALTER TABLE "videos" ADD COLUMN "youtube_description_fetched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "youtube_description_missing_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "youtube_description_pending_at" timestamp with time zone;