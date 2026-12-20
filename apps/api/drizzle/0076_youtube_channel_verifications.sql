CREATE TABLE "youtube_channel_verifications" (
	"user_id" text NOT NULL,
	"channel_id" text NOT NULL,
	"verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "youtube_channel_verifications_pkey" PRIMARY KEY("user_id","channel_id")
);
--> statement-breakpoint
ALTER TABLE "youtube_channel_verifications" ADD CONSTRAINT "youtube_channel_verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "youtube_channel_verifications_channel_idx" ON "youtube_channel_verifications" USING btree ("channel_id");