CREATE TYPE "public"."song_status" AS ENUM('new', 'learning', 'ready');--> statement-breakpoint
CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"band_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"verb" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "songs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"band_id" uuid NOT NULL,
	"title" text NOT NULL,
	"artist" text,
	"normalized_title" text NOT NULL,
	"normalized_artist" text DEFAULT '' NOT NULL,
	"chord_url" text,
	"youtube_url" text,
	"spotify_url" text,
	"genre" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferred_key" text,
	"status" "song_status" DEFAULT 'new' NOT NULL,
	"notes" text,
	"external_source" text,
	"external_id" text,
	"archived_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "songs_band_id_id_key" UNIQUE("band_id","id"),
	CONSTRAINT "songs_title_length" CHECK (char_length("songs"."title") between 1 and 200),
	CONSTRAINT "songs_tags_max" CHECK (cardinality("songs"."tags") <= 10)
);
--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_band_id_bands_id_fk" FOREIGN KEY ("band_id") REFERENCES "public"."bands"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_events_band_created_idx" ON "activity_events" USING btree ("band_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "songs_band_normalized_idx" ON "songs" USING btree ("band_id","normalized_title","normalized_artist");--> statement-breakpoint
CREATE INDEX "songs_band_archived_idx" ON "songs" USING btree ("band_id","archived_at");