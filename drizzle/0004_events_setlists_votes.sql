CREATE TYPE "public"."event_status" AS ENUM('planning', 'confirmed', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('rehearsal', 'jam', 'gig', 'private', 'other');--> statement-breakpoint
CREATE TYPE "public"."setlist_status" AS ENUM('planned', 'played', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."vote_value" AS ENUM('interested', 'not_interested');--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"band_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" "event_type" DEFAULT 'rehearsal' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"venue" text,
	"description" text,
	"status" "event_status" DEFAULT 'planning' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_band_id_id_key" UNIQUE("band_id","id"),
	CONSTRAINT "events_name_length" CHECK (char_length("events"."name") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "setlist_item_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"band_id" uuid NOT NULL,
	"setlist_item_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"value" "vote_value" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setlist_item_votes_item_user_key" UNIQUE("setlist_item_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "setlist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"band_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"status" "setlist_status" DEFAULT 'planned' NOT NULL,
	"planned_key" text,
	"actual_key" text,
	"plan_notes" text,
	"performance_notes" text,
	"is_unplanned" boolean DEFAULT false NOT NULL,
	"recorded_by" text,
	"recorded_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Hand-edited (ADR-0014): drizzle cannot declare DEFERRABLE, and reordering needs it.
	CONSTRAINT "setlist_items_event_position_key" UNIQUE("event_id","position") DEFERRABLE INITIALLY DEFERRED,
	CONSTRAINT "setlist_items_band_id_id_key" UNIQUE("band_id","id"),
	CONSTRAINT "setlist_items_position_positive" CHECK ("setlist_items"."position" >= 1),
	CONSTRAINT "setlist_items_played_recorded" CHECK ("setlist_items"."status" <> 'played' or "setlist_items"."recorded_by" is not null),
	CONSTRAINT "setlist_items_actual_key_when_played" CHECK ("setlist_items"."actual_key" is null or "setlist_items"."status" = 'played'),
	CONSTRAINT "setlist_items_plan_notes_length" CHECK (char_length("setlist_items"."plan_notes") <= 2000),
	CONSTRAINT "setlist_items_performance_notes_length" CHECK (char_length("setlist_items"."performance_notes") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_band_id_bands_id_fk" FOREIGN KEY ("band_id") REFERENCES "public"."bands"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_item_votes" ADD CONSTRAINT "setlist_item_votes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_item_votes" ADD CONSTRAINT "setlist_item_votes_item_fk" FOREIGN KEY ("band_id","setlist_item_id") REFERENCES "public"."setlist_items"("band_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_event_fk" FOREIGN KEY ("band_id","event_id") REFERENCES "public"."events"("band_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_song_fk" FOREIGN KEY ("band_id","song_id") REFERENCES "public"."songs"("band_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_band_status_starts_idx" ON "events" USING btree ("band_id","status","starts_at");--> statement-breakpoint
CREATE INDEX "setlist_items_song_idx" ON "setlist_items" USING btree ("song_id");--> statement-breakpoint
CREATE INDEX "setlist_items_band_status_idx" ON "setlist_items" USING btree ("band_id","status");