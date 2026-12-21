CREATE TABLE `public_course_reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`course_id` integer,
	`slug` text NOT NULL,
	`kind` text NOT NULL,
	`details` text NOT NULL,
	`reporter_email` text NOT NULL,
	`rights_holder` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`inquiry_sent_at` text,
	`resolved_at` text,
	`resolution_note` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `video_courses`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "public_course_reports_kind_check" CHECK("public_course_reports"."kind" IN ('copyright', 'privacy', 'other')),
	CONSTRAINT "public_course_reports_status_check" CHECK("public_course_reports"."status" IN ('open', 'inquiry_sent', 'removed', 'kept', 'rejected'))
);
--> statement-breakpoint
CREATE INDEX `public_course_reports_status_idx` ON `public_course_reports` (`status`,`created_at`);--> statement-breakpoint
ALTER TABLE `channel_opt_outs` ADD `contact_email` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `channel_opt_outs` ADD `note` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `channel_opt_outs` ADD `verified_at` text;