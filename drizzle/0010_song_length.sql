-- Song length (BR-03.13): one new optional column on songs. Every existing song keeps all its
-- values and gets "not known" (null) here; no row is rewritten, so this is safe on a database
-- that is in use, and the previous release keeps working on it (it never reads this column).
ALTER TABLE "songs" ADD COLUMN "duration_seconds" integer;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "songs_duration_range" CHECK ("songs"."duration_seconds" between 1 and 7200);
