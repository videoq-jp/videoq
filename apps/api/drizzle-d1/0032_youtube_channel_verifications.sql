CREATE TABLE `youtube_channel_verifications` (
	`user_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`verified_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	PRIMARY KEY(`user_id`, `channel_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `youtube_channel_verifications_channel_idx` ON `youtube_channel_verifications` (`channel_id`);