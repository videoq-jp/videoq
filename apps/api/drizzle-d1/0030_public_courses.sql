CREATE TABLE `channel_opt_outs` (
	`channel_id` text PRIMARY KEY NOT NULL,
	`requested_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`verified` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `public_courses` (
	`course_id` integer PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`status` text NOT NULL,
	`tier` text DEFAULT 'third_party' NOT NULL,
	`indexable` integer DEFAULT false NOT NULL,
	`published_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`status_reason` text DEFAULT '' NOT NULL,
	`status_changed_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`daily_answer_cap` integer,
	FOREIGN KEY (`course_id`) REFERENCES `video_courses`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "public_courses_status_check" CHECK("public_courses"."status" IN ('published', 'owner_unpublished', 'suspended')),
	CONSTRAINT "public_courses_tier_check" CHECK("public_courses"."tier" IN ('owner_verified', 'third_party')),
	CONSTRAINT "public_courses_daily_answer_cap_check" CHECK("public_courses"."daily_answer_cap" IS NULL OR "public_courses"."daily_answer_cap" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `public_courses_slug_ci_uniq` ON `public_courses` (lower("slug"));--> statement-breakpoint
CREATE INDEX `public_courses_status_idx` ON `public_courses` (`status`);--> statement-breakpoint
CREATE TABLE `public_publishers` (
	`user_id` text PRIMARY KEY NOT NULL,
	`granted_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `videos` ADD `youtube_channel_id` text;--> statement-breakpoint
ALTER TABLE `videos` ADD `youtube_embeddable` integer;--> statement-breakpoint
ALTER TABLE `videos` ADD `youtube_privacy_status` text;--> statement-breakpoint
ALTER TABLE `videos` ADD `youtube_metadata_checked_at` text;