CREATE TABLE "video_youtube_recovery" (
	"video_id" bigint PRIMARY KEY NOT NULL,
	"generation" text DEFAULT '' NOT NULL,
	"manual_attempts" integer DEFAULT 0 NOT NULL,
	"manual_window_started_at" bigint DEFAULT 0 NOT NULL,
	"last_manual_attempt_at" bigint,
	"automatic_attempts" integer DEFAULT 0 NOT NULL,
	"automatic_retry_pending" boolean DEFAULT false NOT NULL,
	CONSTRAINT "video_youtube_recovery_manual_attempts_check" CHECK ("video_youtube_recovery"."manual_attempts" >= 0),
	CONSTRAINT "video_youtube_recovery_automatic_attempts_check" CHECK ("video_youtube_recovery"."automatic_attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "video_youtube_recovery" ADD CONSTRAINT "video_youtube_recovery_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE cascade ON UPDATE no action;