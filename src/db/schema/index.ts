// Single entry point for drizzle-kit and the DB client. Each feature owns its tables (ADR-0007)
// and is re-exported here. Relative paths on purpose (drizzle-kit does not resolve `@/`).
export * from '../../lib/auth/schema';
export * from '../../lib/rate-limit/schema';
export * from '../../lib/activity/schema';
export * from '../../features/members/schema';
export * from '../../features/songs/schema';
export * from '../../lib/settings/schema';
export * from '../../lib/metadata/schema';
export * from '../../features/events/schema';
export * from '../../features/playlists/schema';
