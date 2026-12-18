-- Personal playlists (FR-19, ADR-0024): two new tables. Nothing that exists is changed and no
-- row is rewritten, so this is safe on a database that is in use.
CREATE TABLE "playlist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"band_id" uuid NOT NULL,
	"playlist_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Hand-edited (as in 0004, ADR-0014): drizzle cannot declare DEFERRABLE, and reordering needs it.
	CONSTRAINT "playlist_items_playlist_position_key" UNIQUE("playlist_id","position") DEFERRABLE INITIALLY DEFERRED,
	CONSTRAINT "playlist_items_playlist_song_key" UNIQUE("playlist_id","song_id"),
	CONSTRAINT "playlist_items_position_positive" CHECK ("playlist_items"."position" >= 1),
	CONSTRAINT "playlist_items_note_length" CHECK (char_length("playlist_items"."note") <= 200)
);
--> statement-breakpoint
CREATE TABLE "playlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"band_id" uuid NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "playlists_band_id_id_key" UNIQUE("band_id","id"),
	CONSTRAINT "playlists_name_length" CHECK (char_length("playlists"."name") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_playlist_fk" FOREIGN KEY ("band_id","playlist_id") REFERENCES "public"."playlists"("band_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlist_items" ADD CONSTRAINT "playlist_items_song_fk" FOREIGN KEY ("band_id","song_id") REFERENCES "public"."songs"("band_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_band_id_bands_id_fk" FOREIGN KEY ("band_id") REFERENCES "public"."bands"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "playlists" ADD CONSTRAINT "playlists_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "playlists_owner_idx" ON "playlists" USING btree ("band_id","owner_id");