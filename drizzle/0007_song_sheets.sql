CREATE TABLE "song_sheets" (
	"song_id" uuid PRIMARY KEY NOT NULL,
	"band_id" uuid NOT NULL,
	"body" text NOT NULL,
	"key" text,
	"capo" integer,
	"tempo" integer,
	"note" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "song_sheets_body_length" CHECK (char_length("song_sheets"."body") between 1 and 20000),
	CONSTRAINT "song_sheets_capo_range" CHECK ("song_sheets"."capo" between 0 and 11),
	CONSTRAINT "song_sheets_tempo_range" CHECK ("song_sheets"."tempo" between 30 and 300),
	CONSTRAINT "song_sheets_note_length" CHECK (char_length("song_sheets"."note") <= 200)
);
--> statement-breakpoint
ALTER TABLE "song_sheets" ADD CONSTRAINT "song_sheets_band_id_bands_id_fk" FOREIGN KEY ("band_id") REFERENCES "public"."bands"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_sheets" ADD CONSTRAINT "song_sheets_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_sheets" ADD CONSTRAINT "song_sheets_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_sheets" ADD CONSTRAINT "song_sheets_song_fk" FOREIGN KEY ("band_id","song_id") REFERENCES "public"."songs"("band_id","id") ON DELETE cascade ON UPDATE no action;