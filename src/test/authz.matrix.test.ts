import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Actor } from '@/lib/authz';
import { listOperations } from '@/lib/operations';
import { DomainError } from '@/lib/result';
import { PASSWORD, createWorld, type World } from './members';
import { rowsOf } from './pglite';
import { listActivity } from '@/features/activity/service';
import { listActivityInputSchema } from '@/features/activity/validation';
import { getHome } from '@/features/home';
import { exportCsv, exportJson } from '@/lib/backup/export';
import * as events from '@/features/events/service';
import * as performance from '@/features/events/performance';
import * as setlist from '@/features/events/setlist';
import { createEventInputSchema, listEventsInputSchema } from '@/features/events/validation';
import * as members from '@/features/members/service';
import * as playlists from '@/features/playlists/service';
import type { ServiceCtx } from '@/features/members/service';
import * as songsService from '@/features/songs/service';
import * as songSheet from '@/features/songs/sheet';
import * as songImport from '@/features/songs/import';
import * as settingsService from '@/features/settings/service';
import { searchSongMetadata } from '@/features/songs/online-search';
import {
  createSongInputSchema,
  listSongsInputSchema,
  saveSongSheetInputSchema,
  updateSongInputSchema,
} from '@/features/songs/validation';

// Authorisation matrix (NFR-07, AC-01.5, AC-02.3): every registered operation is called as an
// anonymous visitor, a member and an admin, and must answer according to its declared role.
// A new operation without an entry here fails the "covers every operation" test.

const token = 'unknown-token-unknown-token';
const SETTINGS_ENV = {
  MUSIC_SEARCH_PROVIDER: 'musicbrainz',
  MUSICBRAINZ_CONTACT: undefined,
} as const;
const calls: Record<string, (ctx: ServiceCtx, other: Actor, songId: string) => Promise<unknown>> = {
  ...songCalls(),
  ...eventCalls(),
  ...playlistCalls(),
  'members.setup': (ctx) =>
    members.setupBand(
      ctx,
      {
        bandName: 'X',
        timeZone: 'UTC',
        name: 'X',
        loginId: 'xavier',
        email: 'x@example.com',
        password: PASSWORD,
      },
      { setupToken: undefined },
    ),
  'members.checkSignIn': (ctx) =>
    members.checkSignIn(ctx, { identifier: 'ada@example.com', clientKey: 'matrix' }),
  'members.previewLink': (ctx) => members.previewLink(ctx, { token, clientKey: 'matrix' }),
  'members.acceptInvite': (ctx) =>
    members.acceptInvite(ctx, {
      token,
      name: 'X',
      loginId: 'xavier',
      email: 'x@example.com',
      password: PASSWORD,
      clientKey: 'matrix',
    }),
  'members.redeemReset': (ctx) =>
    members.redeemReset(ctx, { token, password: PASSWORD, clientKey: 'matrix' }),
  'members.list': (ctx) => members.listMembers(ctx),
  'members.updateProfile': (ctx) => members.updateProfile(ctx, { name: 'Renamed' }),
  // Each caller renames only themself; the admin keeps the email the sign-in check above uses.
  'members.updateSignInDetails': (ctx) =>
    members.updateSignInDetails(ctx, {
      loginId: `matrix-${ctx.actor?.role ?? 'anon'}`,
      email: ctx.actor?.role === 'admin' ? 'ada@example.com' : undefined,
    }),
  'members.changePassword': (ctx) =>
    members.changePassword(ctx, { currentPassword: 'wrong wrong', newPassword: PASSWORD }),
  'members.createInvite': (ctx) => members.createInvite(ctx, {}),
  'members.createResetLink': (ctx, other) => members.createResetLink(ctx, { userId: other.userId }),
  'members.listLinks': (ctx) => members.listLinks(ctx),
  'members.revokeLink': (ctx) =>
    members.revokeLink(ctx, { id: '00000000-0000-0000-0000-000000000000' }),
  'members.setRole': (ctx, other) => members.setRole(ctx, { userId: other.userId, role: 'admin' }),
  'members.setActive': (ctx, other) =>
    members.setActive(ctx, { userId: other.userId, active: false }),
  'band.getSettings': (ctx) => members.getBandSettings(ctx),
  'band.updateSettings': (ctx) =>
    members.updateBandSettings(ctx, { name: 'Matrix Band', timeZone: 'UTC', memberLimit: 20 }),
  'home.get': (ctx) => getHome(ctx),
  'activity.list': (ctx) => listActivity(ctx, listActivityInputSchema.parse({})),
  'export.json': (ctx) => exportJson(ctx),
  'export.csv': (ctx) => exportCsv(ctx, 'songs'),
};

let w: World;
let member: Actor;
let target: Actor;
let songId: string;

beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('member@example.com');
  target = await w.addMember('target@example.com');
  songId = (
    await songsService.createSong(
      w.ctx(w.admin),
      createSongInputSchema.parse({ title: 'Fixture song' }),
    )
  ).id;
});
afterAll(async () => {
  await w.close();
});

async function outcome(run: Promise<unknown>): Promise<string> {
  try {
    await run;
    return 'ok';
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
}

async function snapshot(): Promise<string> {
  const result = await w.db.execute(sql`
    select
      (select count(*) from invitations) as invitations,
      (select count(*) from band_members) as members,
      (select count(*) from songs) as songs,
      (select string_agg(song_id::text || body, ',' order by song_id) from song_sheets) as sheets,
      (select string_agg(title || coalesce(chord_url,'') || coalesce(lyrics_url,'') || coalesce(archived_at::text,''), ',' order by id) from songs) as song_state,
      (select string_agg(role::text || active::text || coalesce(avatar,'') || coalesce(instruments,'') || coalesce(bio,''), ',' order by user_id) from band_members) as state,
      (select string_agg(name || username || email, ',' order by id) from "user") as names,
      (select string_agg(name || time_zone || member_limit, ',' order by id) from bands) as bands,
      (select count(*) from playlists) as playlists,
      (select count(*) from playlist_items) as playlist_items,
      (select count(*) from activity_events) as activity`);
  return JSON.stringify(rowsOf(result));
}

const AUTH_ERRORS = ['UNAUTHENTICATED', 'FORBIDDEN'];

describe('authorisation matrix', () => {
  const operations = listOperations();

  it('covers every registered operation and nothing else', () => {
    expect(Object.keys(calls).sort()).toEqual(operations.map((o) => o.name).sort());
  });

  for (const op of operations) {
    describe(`${op.name} (${op.role}, ${op.fr})`, () => {
      const call = calls[op.name];

      it('anonymous caller', async () => {
        const before = await snapshot();
        const result = await outcome(call!(w.ctx(null), target, songId));
        if (op.role === 'public') expect(AUTH_ERRORS).not.toContain(result);
        else expect(result).toBe('UNAUTHENTICATED');
        if (op.role !== 'public') expect(await snapshot()).toBe(before);
      });

      it('member caller', async () => {
        const before = await snapshot();
        const result = await outcome(call!(w.ctx(member), target, songId));
        if (op.role === 'admin') {
          expect(result).toBe('FORBIDDEN');
          expect(await snapshot()).toBe(before);
        } else {
          expect(AUTH_ERRORS).not.toContain(result);
        }
      });

      it('admin caller', async () => {
        const result = await outcome(call!(w.ctx(w.admin), target, songId));
        expect(AUTH_ERRORS).not.toContain(result);
      });
    });
  }
});

function songCalls() {
  return {
    'songs.list': (ctx: ServiceCtx) => songsService.listSongs(ctx, listSongsInputSchema.parse({})),
    'songs.facets': (ctx: ServiceCtx) => songsService.listFacets(ctx),
    'songs.get': (ctx: ServiceCtx, _o: Actor, id: string) => songsService.getSong(ctx, { id }),
    'songs.checkDuplicates': (ctx: ServiceCtx) =>
      songsService.checkDuplicates(ctx, { title: 'Anything' }),
    'songs.create': (ctx: ServiceCtx) =>
      songsService.createSong(
        ctx,
        createSongInputSchema.parse({ title: `Matrix song ${Math.random()}` }),
      ),
    'songs.update': (ctx: ServiceCtx, _o: Actor, id: string) =>
      songsService.updateSong(ctx, updateSongInputSchema.parse({ id, title: 'Renamed by matrix' })),
    'songs.setLink': (ctx: ServiceCtx, _o: Actor, id: string) =>
      songsService.setSongLink(ctx, { id, field: 'lyricsUrl', url: 'https://lyrics.example/m' }),
    'songs.getSheet': (ctx: ServiceCtx, _o: Actor, id: string) =>
      songSheet.getSongSheet(ctx, { songId: id }),
    'songs.saveSheet': (ctx: ServiceCtx, _o: Actor, id: string) =>
      songSheet.saveSongSheet(ctx, saveSongSheetInputSchema.parse({ songId: id, body: 'Am  G' })),
    'songs.addStarter': (ctx: ServiceCtx) =>
      songsService.addStarterSongbook(ctx, [{ title: `Matrix starter ${Math.random()}` }]),
    'songs.checkImport': (ctx: ServiceCtx) =>
      songImport.checkImport(ctx, { songs: [{ row: 0, values: { title: 'Matrix check' } }] }),
    'songs.import': (ctx: ServiceCtx) =>
      songImport.importSongs(ctx, {
        songs: [
          { row: 0, values: { title: `Matrix ${Math.random()}` }, seen: [], repeatOk: false },
        ],
      }),
    'songs.archive': (ctx: ServiceCtx, _o: Actor, id: string) =>
      songsService.archiveSong(ctx, { id }),
    'songs.searchOnline': (ctx: ServiceCtx) =>
      searchSongMetadata(
        { ...ctx, resolveProvider: async () => ({ kind: 'not_configured' }) },
        { q: 'matrix' },
      ),
    'settings.getSearch': (ctx: ServiceCtx) =>
      settingsService.getSearchSettings({ ...ctx, env: SETTINGS_ENV }),
    'settings.setSearchContact': (ctx: ServiceCtx) =>
      settingsService.setSearchContact(
        { ...ctx, env: SETTINGS_ENV },
        { contact: 'https://matrix.test' },
      ),
    'songs.restore': (ctx: ServiceCtx, _o: Actor, id: string) =>
      songsService.restoreSong(ctx, { id }),
  };
}

const NOBODY = '00000000-0000-0000-0000-000000000000';

// Events, setlists and votes. Ids that do not exist answer NOT_FOUND to a signed-in caller, which
// is "not refused": the matrix is about who may call, the service tests cover what happens next.
function eventCalls() {
  const e = (ctx: ServiceCtx) => ({ db: ctx.db, clock: ctx.clock, actor: ctx.actor });
  return {
    'events.list': (ctx: ServiceCtx) => events.listEvents(e(ctx), listEventsInputSchema.parse({})),
    'events.get': (ctx: ServiceCtx) => events.getEvent(e(ctx), { id: NOBODY }),
    'events.create': (ctx: ServiceCtx) =>
      events.createEvent(
        e(ctx),
        createEventInputSchema.parse({ name: 'Matrix event', startsAt: '2030-01-01T10:00' }),
      ),
    'events.update': (ctx: ServiceCtx) =>
      events.updateEvent(e(ctx), {
        id: NOBODY,
        name: 'Renamed',
        type: 'jam',
        startsAt: '2030-01-01T10:00',
      }),
    'events.setStatus': (ctx: ServiceCtx) =>
      events.setEventStatus(e(ctx), { id: NOBODY, status: 'completed' }),
    'events.archive': (ctx: ServiceCtx) => events.archiveEvent(e(ctx), { id: NOBODY }),
    'events.restore': (ctx: ServiceCtx) => events.restoreEvent(e(ctx), { id: NOBODY }),
    'setlist.add': (ctx: ServiceCtx, _o: Actor, id: string) =>
      setlist.addSetlistItem(e(ctx), { eventId: NOBODY, songId: id }),
    'setlist.update': (ctx: ServiceCtx) => setlist.updateSetlistItem(e(ctx), { id: NOBODY }),
    'setlist.reorder': (ctx: ServiceCtx) =>
      setlist.reorderSetlist(e(ctx), { eventId: NOBODY, orderedItemIds: [] }),
    'setlist.remove': (ctx: ServiceCtx) => setlist.removeSetlistItem(e(ctx), { id: NOBODY }),
    'performance.record': (ctx: ServiceCtx) =>
      performance.recordPerformance(e(ctx), { id: NOBODY, status: 'played' }),
    'performance.addUnplanned': (ctx: ServiceCtx, _o: Actor, id: string) =>
      performance.addUnplannedPerformance(e(ctx), { eventId: NOBODY, songId: id }),
    'votes.cast': (ctx: ServiceCtx) =>
      setlist.castVote(e(ctx), { setlistItemId: NOBODY, value: 'interested' }),
  };
}

// Personal playlists. Every operation is open to any member, and then answers only for the
// caller's own playlists: an id that is not theirs is NOT_FOUND, which the playlist service tests
// cover caller by caller (ADR-0024).
function playlistCalls() {
  return {
    'playlists.list': (ctx: ServiceCtx) => playlists.listPlaylists(ctx),
    'playlists.get': (ctx: ServiceCtx) => playlists.getPlaylist(ctx, { id: NOBODY }),
    'playlists.create': (ctx: ServiceCtx) =>
      playlists.createPlaylist(ctx, { name: `Matrix list ${Math.random()}` }),
    'playlists.rename': (ctx: ServiceCtx) =>
      playlists.renamePlaylist(ctx, { id: NOBODY, name: 'Renamed' }),
    'playlists.delete': (ctx: ServiceCtx) => playlists.deletePlaylist(ctx, { id: NOBODY }),
    'playlists.addSong': (ctx: ServiceCtx, _o: Actor, id: string) =>
      playlists.addPlaylistSong(ctx, { playlistId: NOBODY, songId: id }),
    'playlists.removeSong': (ctx: ServiceCtx) => playlists.removePlaylistSong(ctx, { id: NOBODY }),
    'playlists.setNote': (ctx: ServiceCtx) =>
      playlists.setPlaylistItemNote(ctx, { id: NOBODY, note: 'x' }),
    'playlists.reorder': (ctx: ServiceCtx) =>
      playlists.reorderPlaylist(ctx, { playlistId: NOBODY, orderedItemIds: [] }),
  };
}
