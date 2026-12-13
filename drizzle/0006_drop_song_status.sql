-- The New / Learning / Ready status of a song is removed (ADR-0021). This deletes the stored
-- values: nothing reads them any more. How often a song was played is derived from setlists.
ALTER TABLE "songs" DROP COLUMN "status";--> statement-breakpoint
DROP TYPE "public"."song_status";