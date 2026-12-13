-- Events have three statuses (ADR-0023): 'confirmed' is removed, and an event stored as
-- 'confirmed' becomes 'planning' (both meant "upcoming").
ALTER TABLE "events" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
UPDATE "events" SET "status" = 'planning' WHERE "status" = 'confirmed';--> statement-breakpoint
DROP TYPE "public"."event_status";--> statement-breakpoint
CREATE TYPE "public"."event_status" AS ENUM('planning', 'completed', 'cancelled');--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "status" SET DATA TYPE "public"."event_status" USING "status"::"public"."event_status";--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "status" SET DEFAULT 'planning';
