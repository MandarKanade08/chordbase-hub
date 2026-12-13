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
