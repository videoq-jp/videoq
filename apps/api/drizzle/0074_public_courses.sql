CREATE TABLE "channel_opt_outs" (
	"channel_id" text PRIMARY KEY NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public_courses" (
	"course_id" bigint PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"status" text NOT NULL,
	"tier" text DEFAULT 'third_party' NOT NULL,
	"indexable" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status_reason" text DEFAULT '' NOT NULL,
	"status_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"daily_answer_cap" integer,
	CONSTRAINT "public_courses_status_check" CHECK ("public_courses"."status" IN ('published', 'owner_unpublished', 'suspended')),
	CONSTRAINT "public_courses_tier_check" CHECK ("public_courses"."tier" IN ('owner_verified', 'third_party')),
	CONSTRAINT "public_courses_daily_answer_cap_check" CHECK ("public_courses"."daily_answer_cap" IS NULL OR "public_courses"."daily_answer_cap" >= 0)
);
--> statement-breakpoint
CREATE TABLE "public_publishers" (
	"user_id" text PRIMARY KEY NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "youtube_channel_id" text;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "youtube_embeddable" boolean;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "youtube_privacy_status" text;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "youtube_metadata_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "public_courses" ADD CONSTRAINT "public_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."video_courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_publishers" ADD CONSTRAINT "public_publishers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "public_courses_slug_ci_uniq" ON "public_courses" USING btree (lower("slug"));--> statement-breakpoint
CREATE INDEX "public_courses_status_idx" ON "public_courses" USING btree ("status");