CREATE TABLE `video_youtube_recovery` (
	`video_id` integer PRIMARY KEY NOT NULL,
	`generation` text DEFAULT '' NOT NULL,
	`manual_attempts` integer DEFAULT 0 NOT NULL,
	`manual_window_started_at` integer DEFAULT 0 NOT NULL,
	`last_manual_attempt_at` integer,
	`automatic_attempts` integer DEFAULT 0 NOT NULL,
	`automatic_retry_pending` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "video_youtube_recovery_manual_attempts_check" CHECK("video_youtube_recovery"."manual_attempts" >= 0),
	CONSTRAINT "video_youtube_recovery_automatic_attempts_check" CHECK("video_youtube_recovery"."automatic_attempts" >= 0)
);
