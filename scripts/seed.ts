/**
 * Demo data for a look at the finished app on a local database.
 *   npm run db:seed
 *
 * Adds dummy members, songs, events, votes and play history to the band in the local database. An
 * empty database gets a demo band first. Everything goes through the same services as the app, so
 * rules, duplicate checks and the activity log apply. The dummy sign-ins are written to
 * `.data/demo-accounts.json` (git-ignored), never printed. Set SEED_PASSWORD (10+ characters) to
 * choose their password; otherwise one is generated.
 *
 * Refuses to run in production, and does nothing when the demo members already exist.
 * Nothing can be hard-deleted afterwards (ADR-0012): archive the songs and events and deactivate
 * the dummy members, or restore a copy of the database folder taken before seeding.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { asc, eq } from 'drizzle-orm';
import { parseEnv } from '../src/config/env';
import { addUnplannedPerformance, recordPerformance } from '../src/features/events/performance';
import { createEvent, setEventStatus } from '../src/features/events/service';
import { addSetlistItem, castVote } from '../src/features/events/setlist';
import type { EventType } from '../src/features/events/validation';
import { bandMembers, bands } from '../src/features/members/schema';
import {
  acceptInvite,
  createInvite,
  resolveActor,
  setupBand,
  updateProfile,
} from '../src/features/members/service';
import { createSong, type DuplicateMatch } from '../src/features/songs/service';
import { createSongInputSchema } from '../src/features/songs/validation';
import { findUserByEmail, findUserByLoginId } from '../src/lib/auth/accounts';
import type { Actor } from '../src/lib/authz';
import { fixedClock } from '../src/lib/clock';
import { createDb } from '../src/lib/db/client';
import type { Db } from '../src/lib/db/types';
import { chordSearchUrl } from '../src/lib/music/chords';
import { DomainError } from '../src/lib/result';

const DAY = 24 * 60 * 60 * 1000;
const ACCOUNTS_FILE = './.data/demo-accounts.json';

/** Addresses under a reserved test domain: they can never belong to a real person. */
const DEMO_MEMBERS = [
  {
    name: 'Arjun Mehta',
    loginId: 'arjun.mehta',
    email: 'arjun@demo.chordbase.test',
    avatar: 'guitar',
    instruments: 'Lead guitar',
    bio: 'Solos first, questions later.',
  },
  {
    name: 'Zoya Khan',
    loginId: 'zoya.khan',
    email: 'zoya@demo.chordbase.test',
    avatar: 'mic',
    instruments: 'Vocals',
    bio: undefined,
  },
  // No email: signs in with the login ID only.
  {
    name: 'Dev Patel',
    loginId: 'dev.patel',
    email: undefined,
    avatar: 'drums',
    instruments: 'Drums',
    bio: undefined,
  },
  {
    name: 'Neha Iyer',
    loginId: 'neha.iyer',
    email: 'neha@demo.chordbase.test',
    avatar: undefined,
    instruments: 'Keys, backing vocals',
    bio: undefined,
  },
] as const;
const DEMO_ADMIN = {
  name: 'Maya Rao',
  loginId: 'maya.rao',
  email: 'maya@demo.chordbase.test',
} as const;

interface SongDef {
  title: string;
  artist?: string;
  genre?: string;
  tags?: string;
  key?: string;
  /** Save a chords link (a search on the chord site). Without it the app offers "Find chords". */
  chords?: boolean;
  youtube?: boolean;
  spotify?: boolean;
  notes?: string;
}

const SONGS: SongDef[] = [
  {
    title: 'Hotel California',
    artist: 'Eagles',
    genre: 'Rock',
    tags: 'classic, long solo',
    key: 'Bm',
    chords: true,
    youtube: true,
    notes: 'Capo 7 for the acoustic intro. Dev counts in the second solo.',
  },
  {
    title: 'Wonderwall',
    artist: 'Oasis',
    genre: 'Britpop',
    tags: 'acoustic, singalong',
    key: 'F#m',
    chords: true,
  },
  {
    title: 'Tum Hi Ho',
    artist: 'Arijit Singh',
    genre: 'Bollywood',
    tags: 'slow, ballad',
    key: 'Am',
    chords: true,
    spotify: true,
  },
  {
    title: 'Come Together',
    artist: 'The Beatles',
    genre: 'Rock',
    tags: 'classic',
    key: 'Dm',
    chords: true,
  },
  {
    title: 'Sweet Child O Mine',
    artist: 'Guns N Roses',
    genre: 'Rock',
    tags: 'long solo',
    key: 'D',
    chords: true,
    youtube: true,
    notes: 'Intro riff still drags. Practise with the click at 120.',
  },
  {
    title: 'Kun Faya Kun',
    artist: 'A. R. Rahman',
    genre: 'Sufi',
    tags: 'slow',
    key: 'G',
    youtube: true,
  },
  {
    title: 'Fly Me to the Moon',
    artist: 'Frank Sinatra',
    genre: 'Jazz',
    tags: 'swing',
    key: 'C',
  },
  {
    title: 'Zombie',
    artist: 'The Cranberries',
    genre: 'Rock',
    key: 'Em',
    chords: true,
  },
  {
    title: 'Iktara',
    artist: 'Amit Trivedi',
    genre: 'Bollywood',
    tags: 'acoustic',
    key: 'D',
  },
  { title: 'Creep', artist: 'Radiohead', genre: 'Alternative', key: 'G' },
  {
    title: 'Stand by Me',
    artist: 'Ben E. King',
    genre: 'Soul',
    tags: 'classic, singalong',
    key: 'A',
    chords: true,
  },
  {
    title: 'Superstition',
    artist: 'Stevie Wonder',
    genre: 'Funk',
    key: 'Ebm',
    youtube: true,
  },
  {
    title: 'Yellow',
    artist: 'Coldplay',
    genre: 'Alternative',
    tags: 'singalong',
    key: 'B',
    chords: true,
    spotify: true,
  },
  {
    title: 'Channa Mereya',
    artist: 'Arijit Singh',
    genre: 'Bollywood',
    tags: 'ballad, singalong',
    key: 'Em',
    chords: true,
  },
  {
    title: 'Summer of 69',
    artist: 'Bryan Adams',
    genre: 'Rock',
    tags: 'crowd pleaser',
    key: 'D',
    chords: true,
  },
  {
    title: 'Pehla Nasha',
    artist: 'Udit Narayan',
    genre: 'Bollywood',
    tags: 'slow, classic',
    key: 'E',
  },
  { title: 'Office blues jam in E', notes: 'Twelve bars, everyone takes a turn.' },
];

type Vote = 'interested' | 'not_interested' | null;

interface PlanItem {
  song: string;
  key?: string;
  notes?: string;
  /** One entry per demo member, in order. */
  votes?: Vote[];
  /** Past events: what happened. Omitted = left as planned. */
  result?: 'played' | 'skipped';
  playedKey?: string;
  playedNotes?: string;
}

interface EventDef {
  name: string;
  type: EventType;
  /** Days from today; negative = in the past. */
  inDays: number;
  time: string;
  venue?: string;
  description?: string;
  status?: 'completed';
  items: PlanItem[];
  /** A song played without being planned (past events only). */
  unplanned?: { song: string; key?: string; notes?: string };
}

const EVENTS: EventDef[] = [
  {
    name: 'Lunch-break rehearsal',
    type: 'rehearsal',
    inDays: -56,
    time: '13:00',
    venue: 'Meeting room 4B',
    status: 'completed',
    items: [
      { song: 'Hotel California', result: 'played', playedKey: 'Am' },
      { song: 'Yellow', result: 'played' },
      { song: 'Wonderwall', result: 'played' },
      { song: 'Summer of 69', result: 'played', playedNotes: 'Too fast. Follow the click.' },
    ],
  },
  {
    name: 'Quarterly townhall set',
    type: 'gig',
    inDays: -28,
    time: '17:30',
    venue: 'Cafeteria stage',
    description: 'Three songs before the townhall, two after. Keep the volume office-friendly.',
    status: 'completed',
    items: [
      { song: 'Wonderwall', result: 'played' },
      { song: 'Tum Hi Ho', result: 'played', playedNotes: 'Everyone sang the chorus.' },
      {
        song: 'Hotel California',
        result: 'played',
        playedNotes: 'Solo ran long, the ending was messy.',
      },
      { song: 'Stand by Me', result: 'played', playedKey: 'G' },
      { song: 'Zombie', result: 'played' },
      { song: 'Come Together', result: 'skipped', playedNotes: 'Ran out of time.' },
    ],
    unplanned: { song: 'Creep', key: 'G', notes: 'Encore by request.' },
  },
  {
    name: 'Friday office jam',
    type: 'jam',
    inDays: -8,
    time: '18:00',
    venue: 'Terrace',
    items: [
      { song: 'Come Together' },
      { song: 'Creep' },
      { song: 'Zombie' },
      { song: 'Fly Me to the Moon' },
    ],
  },
  {
    name: 'Year-end office party',
    type: 'gig',
    inDays: 5,
    time: '19:00',
    venue: 'Cafeteria stage',
    description: 'Load-in at 17:30. About 45 minutes, mostly singalongs.',
    items: [
      { song: 'Wonderwall', votes: ['interested', 'interested', 'interested', null] },
      { song: 'Summer of 69', votes: ['interested', null, 'interested', 'interested'] },
      {
        song: 'Tum Hi Ho',
        key: 'Am',
        notes: 'Start with just keys and vocals.',
        votes: ['interested', 'interested', 'not_interested', 'interested'],
      },
      { song: 'Sweet Child O Mine', votes: ['interested', 'not_interested', null, null] },
      { song: 'Channa Mereya', votes: [null, 'interested', 'interested', 'interested'] },
      {
        song: 'Hotel California',
        votes: ['interested', 'interested', 'interested', 'interested'],
      },
      { song: 'Superstition', votes: ['not_interested', null, 'interested', 'not_interested'] },
      { song: 'Stand by Me', key: 'A' },
    ],
  },
  {
    name: 'New joiners welcome jam',
    type: 'jam',
    inDays: 19,
    time: '18:00',
    venue: 'Terrace',
    items: [
      { song: 'Yellow', votes: ['interested', null, null, 'interested'] },
      { song: 'Kun Faya Kun', votes: [null, 'interested', null, null] },
      { song: 'Pehla Nasha' },
    ],
  },
  {
    name: 'January rehearsal',
    type: 'rehearsal',
    inDays: 33,
    time: '13:00',
    venue: 'Meeting room 4B',
    items: [],
  },
];

/** `YYYY-MM-DDTHH:mm` as a member would type it in the band's time zone. */
function localInput(instant: Date, timeZone: string, time: string): string {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
  return `${day}T${time}`;
}

function songInput(def: SongDef) {
  const query = [def.title, def.artist].filter(Boolean).join(' ');
  return createSongInputSchema.parse({
    title: def.title,
    artist: def.artist,
    genre: def.genre,
    tags: def.tags,
    preferredKey: def.key,
    notes: def.notes,
    chordUrl: def.chords ? chordSearchUrl(def.title) : undefined,
    youtubeUrl: def.youtube
      ? `https://www.youtube.com/results?${new URLSearchParams({ search_query: query })}`
      : undefined,
    spotifyUrl: def.spotify
      ? `https://open.spotify.com/search/${encodeURIComponent(query)}`
      : undefined,
  });
}

async function main() {
  const env = parseEnv(process.env as Record<string, string | undefined>);
  if (env.NODE_ENV === 'production') {
    throw new Error('Demo data is for a local database only: refusing to run in production.');
  }
  // Demo members cannot be deleted afterwards, so they must never land in a real database. A shell
  // that still has DATABASE_URL set from running a migration is exactly how that would happen.
  if (env.DATABASE_URL && process.env.SEED_ALLOW_DATABASE_URL !== 'true') {
    throw new Error(
      'DATABASE_URL is set, so this would load demo data into that database. Demo data is for the ' +
        'embedded local database: unset DATABASE_URL first. For a throwaway PostgreSQL only, set ' +
        'SEED_ALLOW_DATABASE_URL=true.',
    );
  }
  const handle = await createDb(env.DATABASE_URL);
  const db = handle.db as unknown as Db;
  try {
    // By email as well as by login ID: demo members created before login IDs existed got theirs
    // from the migration, so only the email still matches for them.
    if (
      (await findUserByEmail(db, DEMO_MEMBERS[0].email)) ||
      (await findUserByLoginId(db, DEMO_MEMBERS[0].loginId))
    ) {
      console.log('Demo data is already loaded (the demo members exist). Nothing was changed.');
      return;
    }

    const now = new Date();
    const clock = fixedClock(new Date(now.getTime() - 70 * DAY).toISOString());
    const ctx = (actor: Actor | null) => ({ db, clock, actor });
    const seedPassword = process.env.SEED_PASSWORD;
    if (seedPassword !== undefined && seedPassword.length < 10) {
      throw new Error('SEED_PASSWORD must have at least 10 characters.');
    }
    const password = seedPassword ?? randomBytes(12).toString('base64url');
    const accounts: { name: string; loginId: string; email: string | null; role: string }[] = [];

    // The band: the one that exists, or a demo band in an empty database.
    let [band] = await db.select().from(bands).orderBy(asc(bands.createdAt)).limit(1);
    let admin: Actor;
    if (band) {
      // Invitations are issued by the band's longest-standing active admin.
      const people = await db
        .select({ userId: bandMembers.userId, role: bandMembers.role, active: bandMembers.active })
        .from(bandMembers)
        .where(eq(bandMembers.bandId, band.id))
        .orderBy(asc(bandMembers.joinedAt));
      const firstAdmin = people.find((m) => m.role === 'admin' && m.active);
      if (!firstAdmin) throw new Error('The band has no active admin: fix that in the app first.');
      admin = { userId: firstAdmin.userId, bandId: band.id, role: 'admin' };
    } else {
      const created = await setupBand(
        ctx(null),
        {
          bandName: 'The Night Owls',
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          name: DEMO_ADMIN.name,
          loginId: DEMO_ADMIN.loginId,
          email: DEMO_ADMIN.email,
          password,
        },
        { setupToken: undefined },
      );
      admin = { userId: created.userId, bandId: created.bandId, role: 'admin' };
      accounts.push({
        name: DEMO_ADMIN.name,
        loginId: DEMO_ADMIN.loginId,
        email: DEMO_ADMIN.email,
        role: 'admin',
      });
      [band] = await db.select().from(bands).where(eq(bands.id, created.bandId));
    }
    if (!band) throw new Error('Band not found.');
    const timeZone = band.timeZone;

    // Dummy members, through the real invite flow. Stops quietly at the band's member limit.
    const members: Actor[] = [];
    for (const person of DEMO_MEMBERS) {
      try {
        const invite = await createInvite(ctx(admin), {});
        const { userId } = await acceptInvite(ctx(null), {
          token: invite.token,
          name: person.name,
          loginId: person.loginId,
          email: person.email,
          password,
          clientKey: `seed-${person.loginId}`,
        });
        const actor = await resolveActor(db, userId);
        if (actor) {
          members.push(actor);
          await updateProfile(ctx(actor), {
            name: person.name,
            avatar: person.avatar,
            instruments: person.instruments,
            bio: person.bio,
          });
        }
        accounts.push({
          name: person.name,
          loginId: person.loginId,
          email: person.email ?? null,
          role: 'member',
        });
      } catch (error) {
        if (error instanceof DomainError && error.code === 'CONFLICT') {
          console.log(`Stopped adding members: ${error.message}`);
          break;
        }
        throw error;
      }
      clock.advance(60 * 60 * 1000);
    }
    // Everything else is done as the dummy members, so the real accounts' names stay out of it.
    const actors = members.length > 0 ? members : [admin];
    const actorAt = (index: number) => actors[index % actors.length]!;

    // Songs. A song that already exists (same title and artist) is reused, not duplicated.
    const songIds = new Map<string, string>();
    let createdSongs = 0;
    for (const [index, def] of SONGS.entries()) {
      try {
        const song = await createSong(ctx(actorAt(index)), songInput(def));
        songIds.set(def.title, song.id);
        createdSongs += 1;
      } catch (error) {
        const matches =
          error instanceof DomainError && error.code === 'CONFLICT'
            ? (error.details as { matches?: DuplicateMatch[] } | undefined)?.matches
            : undefined;
        if (!matches?.[0]) throw error;
        songIds.set(def.title, matches[0].id);
      }
      clock.advance(3 * 60 * 60 * 1000);
    }
    const songId = (title: string) => {
      const id = songIds.get(title);
      if (!id) throw new Error(`Seed refers to an unknown song: ${title}`);
      return id;
    };

    // Events, oldest first, each created a week ahead of its date and recorded the day after.
    let createdEvents = 0;
    for (const [index, def] of EVENTS.entries()) {
      const startsAt = new Date(now.getTime() + def.inDays * DAY);
      const createdAt = new Date(Math.min(startsAt.getTime() - 7 * DAY, now.getTime()));
      clock.set(createdAt.toISOString());
      const organiser = actorAt(index);
      const event = await createEvent(ctx(organiser), {
        name: def.name,
        type: def.type,
        startsAt: localInput(startsAt, timeZone, def.time),
        venue: def.venue,
        description: def.description,
      });
      createdEvents += 1;

      const itemIds: string[] = [];
      for (const item of def.items) {
        clock.advance(10 * 60 * 1000);
        const added = await addSetlistItem(ctx(organiser), {
          eventId: event.id,
          songId: songId(item.song),
          plannedKey: item.key,
          planNotes: item.notes,
        });
        itemIds.push(added.id);
        for (const [voter, value] of (item.votes ?? []).entries()) {
          const member = members[voter];
          if (member && value) {
            await castVote(ctx(member), { setlistItemId: added.id, value });
          }
        }
      }

      const past = def.inDays < 0;
      if (past) {
        clock.set(new Date(Math.min(startsAt.getTime() + DAY, now.getTime())).toISOString());
        for (const [position, item] of def.items.entries()) {
          if (!item.result) continue;
          await recordPerformance(ctx(organiser), {
            id: itemIds[position]!,
            status: item.result,
            actualKey: item.playedKey,
            performanceNotes: item.playedNotes,
          });
        }
        if (def.unplanned) {
          await addUnplannedPerformance(ctx(organiser), {
            eventId: event.id,
            songId: songId(def.unplanned.song),
            actualKey: def.unplanned.key,
            performanceNotes: def.unplanned.notes,
          });
        }
      }
      if (def.status) {
        await setEventStatus(ctx(organiser), {
          id: event.id,
          status: def.status,
          markRemainingSkipped: false,
        });
      }
    }

    mkdirSync('./.data', { recursive: true });
    writeFileSync(
      ACCOUNTS_FILE,
      `${JSON.stringify({ note: 'Dummy sign-ins for the local demo data. Not real people.', password, accounts }, null, 2)}\n`,
    );
    console.log(
      `Demo data loaded into "${band.name}" (${handle.kind}): ${members.length} dummy members, ` +
        `${createdSongs} songs (${SONGS.length - createdSongs} already existed), ${createdEvents} events.`,
    );
    console.log(`Dummy sign-ins: ${ACCOUNTS_FILE}`);
  } finally {
    await handle.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
