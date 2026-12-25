import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loginIdBase, uniqueLoginId } from '../lib/auth/login-id';
import { MIGRATIONS_DIR } from '../test/pglite';

// Migrations that change existing rows are tested on a database that already holds data
// (NFR-11): the earlier migrations are applied, rows are inserted the way the previous release
// stored them, and only then the migration under test runs.

const journal = (
  JSON.parse(fs.readFileSync(path.join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string }[];
  }
).entries;

async function applyMigrations(client: PGlite, from: number, to: number): Promise<void> {
  for (const entry of journal.filter((e) => e.idx >= from && e.idx <= to)) {
    const file = fs.readFileSync(path.join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf8');
    for (const statement of file.split('--> statement-breakpoint')) {
      if (statement.trim()) await client.exec(statement);
    }
  }
}

let client: PGlite;
beforeEach(() => {
  client = new PGlite();
});
afterEach(async () => {
  await client.close();
});

describe('0005: login IDs for members who already exist (ADR-0020)', () => {
  // In the order they joined. The comment is the login ID each one must end up with.
  const emails = [
    'John.Doe@example.com', // john.doe
    'john.doe@other.org', // john.doe2
    'bo2@example.com', // bo2
    'bo@example.com', // member  ("bo" is too short to be a login ID)
    'a@example.com', // member2
    'first+tag@example.com', // firsttag
    '.dotted.@example.com', // dotted
    `${'x'.repeat(40)}@example.com`, // 24 x's
    'maya_rao-2@example.com', // maya_rao-2
  ];

  it('gives every existing user the ID the app would give them, and makes the column mandatory', async () => {
    await applyMigrations(client, 0, 4);
    for (const [i, email] of emails.entries()) {
      await client.query(
        `insert into "user" (id, name, email, "createdAt") values ($1, $2, $3, $4)`,
        [`user-${i}`, `User ${i}`, email, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()],
      );
    }

    await applyMigrations(client, 5, 5);

    const taken = new Set<string>();
    const expected = emails.map((email) => uniqueLoginId(loginIdBase(email), taken));
    const { rows } = await client.query<{ username: string }>(
      `select username from "user" order by "createdAt", id`,
    );
    expect(rows.map((r) => r.username)).toEqual(expected);
    expect(expected.slice(0, 5)).toEqual(['john.doe', 'john.doe2', 'bo2', 'member', 'member2']);

    // From here on a user cannot exist without a valid, unique login ID.
    const insert = (id: string, username: string | null) =>
      client.query(`insert into "user" (id, name, email, username) values ($1, 'X', $2, $3)`, [
        id,
        `${id}@example.com`,
        username,
      ]);
    await expect(insert('n-1', null)).rejects.toThrow();
    await expect(insert('n-2', 'john.doe')).rejects.toThrow();
    await expect(insert('n-3', 'Not Valid')).rejects.toThrow();
    await expect(insert('n-4', 'valid.one')).resolves.toBeDefined();
  });

  it('applies to an empty database', async () => {
    await applyMigrations(client, 0, 5);
    const { rows } = await client.query(`select count(*)::int as n from "user"`);
    expect(rows).toEqual([{ n: 0 }]);
  });
});

describe('0010: song length on a Songbook that is in use (BR-03.13)', () => {
  /** A band, a member and two songs, stored the way the release before 0010 stored them. */
  async function seedBeforeLengths(): Promise<string> {
    await applyMigrations(client, 0, 9);
    await client.query(
      `insert into "user" (id, name, email, username) values ('u-1', 'Ada', 'ada@example.com', 'ada')`,
    );
    const { rows } = await client.query<{ id: string }>(
      `insert into bands (name) values ('The Band') returning id`,
    );
    const bandId = rows[0]!.id;
    for (const [title, key] of [
      ['Hotel California', 'Bm'],
      ['Dus Bahane', null],
    ]) {
      await client.query(
        `insert into songs (band_id, title, normalized_title, preferred_key, tags, created_by, updated_by)
         values ($1, $2, lower($2), $3, '{classic}', 'u-1', 'u-1')`,
        [bandId, title, key],
      );
    }
    return bandId;
  }
  const songs = () =>
    client.query<Record<string, unknown>>(
      `select title, normalized_title, preferred_key, tags, created_by, duration_seconds
       from songs order by title`,
    );

  it('keeps every song as it was and marks its length as not known', async () => {
    await seedBeforeLengths();
    const before = await client.query(`select * from songs order by title`);

    await applyMigrations(client, 10, 10);

    const after = await client.query<Record<string, unknown>>(`select * from songs order by title`);
    // The same rows with the same values, plus the one new column.
    const withoutLength = after.rows.map((row) => {
      const rest = { ...row };
      delete rest.duration_seconds;
      return rest;
    });
    expect(withoutLength).toEqual(before.rows);
    expect((await songs()).rows.map((r) => r.duration_seconds)).toEqual([null, null]);
  });

  it('lets the previous release keep writing songs, and guards the range of the new column', async () => {
    const bandId = await seedBeforeLengths();
    await applyMigrations(client, 10, 10);

    // An insert that does not know the column, as the release before this one sends it.
    await client.query(
      `insert into songs (band_id, title, normalized_title, created_by, updated_by)
       values ($1, 'Added by the old release', 'added by the old release', 'u-1', 'u-1')`,
      [bandId],
    );
    expect((await songs()).rows).toHaveLength(3);

    const setLength = (seconds: number | null) =>
      client.query(`update songs set duration_seconds = $1 where title = 'Dus Bahane'`, [seconds]);
    await expect(setLength(0)).rejects.toThrow();
    await expect(setLength(7201)).rejects.toThrow();
    await expect(setLength(245)).resolves.toBeDefined();
    await expect(setLength(null)).resolves.toBeDefined();
  });

  it('applies to an empty database', async () => {
    await applyMigrations(client, 0, 10);
    const { rows } = await client.query(`select count(*)::int as n from songs`);
    expect(rows).toEqual([{ n: 0 }]);
  });
});
