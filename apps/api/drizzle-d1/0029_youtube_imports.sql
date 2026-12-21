CREATE TABLE `youtube_import_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`youtube_video_id` text NOT NULL,
	`allowance` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "youtube_import_events_allowance_check" CHECK("youtube_import_events"."allowance" IN ('plan', 'public'))
);
--> statement-breakpoint
CREATE INDEX `youtube_import_events_user_created_idx` ON `youtube_import_events` (`user_id`,`allowance`,`created_at`);--> statement-breakpoint
CREATE INDEX `youtube_import_events_created_idx` ON `youtube_import_events` (`created_at`);--> statement-breakpoint
CREATE TABLE `youtube_transcript_cache` (
	`youtube_video_id` text PRIMARY KEY NOT NULL,
	`transcript` text NOT NULL,
	`duration_seconds` integer NOT NULL,
	`fetched_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "youtube_transcript_cache_duration_check" CHECK("youtube_transcript_cache"."duration_seconds" >= 0)
);
