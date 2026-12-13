-- Login IDs (ADR-0020), member profile fields and a lyrics link.
-- Hand-edited after `drizzle-kit generate`: the login ID column is added empty, filled for the
-- members who already exist, and only then made mandatory.
ALTER TABLE "user" ADD COLUMN "username" text;--> statement-breakpoint
-- Existing members get a login ID from the part of their email before the "@"
-- ("John.Doe@x.com" -> "john.doe"); a number is appended when two would collide.
-- The same rule as loginIdBase() / uniqueLoginId() in src/lib/auth/login-id.ts.
DO $$
DECLARE
  r record;
  base text;
  candidate text;
  n integer;
BEGIN
  FOR r IN SELECT "id", "email" FROM "user" ORDER BY "createdAt", "id" LOOP
    base := lower(split_part(r."email", '@', 1));
    base := regexp_replace(base, '[^a-z0-9._-]', '', 'g');
    base := regexp_replace(base, '^[^a-z0-9]+', '');
    base := left(base, 24);
    base := regexp_replace(base, '[^a-z0-9]+$', '');
    IF char_length(base) < 3 THEN
      base := 'member';
    END IF;
    candidate := base;
    n := 2;
    WHILE EXISTS (SELECT 1 FROM "user" WHERE "username" = candidate) LOOP
      candidate := base || n;
      n := n + 1;
    END LOOP;
    UPDATE "user" SET "username" = candidate WHERE "id" = r."id";
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "username" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "band_members" ADD COLUMN "avatar" text;--> statement-breakpoint
ALTER TABLE "band_members" ADD COLUMN "instruments" text;--> statement-breakpoint
ALTER TABLE "band_members" ADD COLUMN "bio" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "lyrics_url" text;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_username_unique" UNIQUE("username");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_username_format" CHECK ("user"."username" ~ '^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$');--> statement-breakpoint
ALTER TABLE "band_members" ADD CONSTRAINT "band_members_avatar_length" CHECK (char_length("band_members"."avatar") <= 40);--> statement-breakpoint
ALTER TABLE "band_members" ADD CONSTRAINT "band_members_instruments_length" CHECK (char_length("band_members"."instruments") <= 80);--> statement-breakpoint
ALTER TABLE "band_members" ADD CONSTRAINT "band_members_bio_length" CHECK (char_length("band_members"."bio") <= 500);
