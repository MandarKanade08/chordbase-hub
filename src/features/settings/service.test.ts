import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activityEvents } from '@/lib/activity/schema';
import type { Actor } from '@/lib/authz';
import { resolveProvider } from '@/lib/metadata/resolve';
import { DomainError } from '@/lib/result';
import { createWorld, type World } from '@/test/members';
import { getSearchSettings, setSearchContact, type SettingsCtx } from './service';

let w: World;
let member: Actor;
beforeAll(async () => {
  w = await createWorld();
  member = await w.addMember('bo@example.com', 'Bo');
});
afterAll(async () => {
  await w.close();
});

type Env = SettingsCtx['env'];
const NO_ENV: Env = { MUSIC_SEARCH_PROVIDER: 'musicbrainz', MUSICBRAINZ_CONTACT: undefined };
const ctx = (actor: Actor | null, env: Env = NO_ENV): SettingsCtx => ({ ...w.ctx(actor), env });
const code = async (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (e: unknown) => (e instanceof DomainError ? e.code : 'other'),
  );

describe('search contact setting', () => {
  it('starts empty: online search is not configured', async () => {
    expect(await getSearchSettings(ctx(w.admin))).toEqual({
      provider: 'musicbrainz',
      active: null,
      stored: null,
    });
    expect((await resolveProvider(w.db, NO_ENV)).kind).toBe('not_configured');
  });

  it('is admin-only', async () => {
    expect(await code(getSearchSettings(ctx(member)))).toBe('FORBIDDEN');
    expect(await code(setSearchContact(ctx(member), { contact: 'https://band.test' }))).toBe(
      'FORBIDDEN',
    );
    expect(await code(setSearchContact(ctx(null), { contact: 'https://band.test' }))).toBe(
      'UNAUTHENTICATED',
    );
  });

  it('rejects placeholders and malformed values with a field error', async () => {
    for (const contact of ['https://github.com/your-name/chordbase-hub', 'nope', 'a (b)']) {
      const error = await setSearchContact(ctx(w.admin), { contact }).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('VALIDATION');
      expect((error as DomainError).fieldErrors?.contact?.[0]).toBeTruthy();
    }
    expect((await getSearchSettings(ctx(w.admin))).stored).toBeNull();
  });

  it('saves a contact that then turns online search on, and logs it without the value', async () => {
    const saved = await setSearchContact(ctx(w.admin), { contact: '  https://band.test/hub ' });
    expect(saved).toMatchObject({
      stored: 'https://band.test/hub',
      active: { contact: 'https://band.test/hub', source: 'settings' },
    });
    const resolved = await resolveProvider(w.db, NO_ENV);
    expect(resolved).toMatchObject({ kind: 'ready', source: 'settings' });

    const rows = await w.db.select().from(activityEvents);
    const row = rows.find((r) => r.verb === 'settings.search_contact_set');
    expect(row?.summary).toBe('Ada Admin set the contact for online song search');
    expect(JSON.stringify(rows)).not.toContain('band.test');
  });

  it('lets a real environment value win, and ignores a placeholder one', async () => {
    const fromEnv: Env = {
      MUSIC_SEARCH_PROVIDER: 'musicbrainz',
      MUSICBRAINZ_CONTACT: 'https://env.test',
    };
    expect((await getSearchSettings(ctx(w.admin, fromEnv))).active).toEqual({
      contact: 'https://env.test',
      source: 'env',
    });
    expect(await resolveProvider(w.db, fromEnv)).toMatchObject({ kind: 'ready', source: 'env' });

    const placeholder: Env = {
      MUSIC_SEARCH_PROVIDER: 'musicbrainz',
      MUSICBRAINZ_CONTACT: 'https://github.com/your-name/chordbase-hub',
    };
    expect((await resolveProvider(w.db, placeholder)).kind).toBe('ready');
    expect((await getSearchSettings(ctx(w.admin, placeholder))).active?.source).toBe('settings');
  });

  it('reuses one provider (and so one rate spacer) per contact', async () => {
    const a = await resolveProvider(w.db, NO_ENV);
    const b = await resolveProvider(w.db, NO_ENV);
    expect(a.kind === 'ready' && b.kind === 'ready' && a.provider === b.provider).toBe(true);
  });

  it('is switched off by MUSIC_SEARCH_PROVIDER=none whatever is stored', async () => {
    const off: Env = { MUSIC_SEARCH_PROVIDER: 'none', MUSICBRAINZ_CONTACT: undefined };
    expect(await resolveProvider(w.db, off)).toEqual({ kind: 'disabled' });
    expect((await getSearchSettings(ctx(w.admin, off))).provider).toBe('none');
  });

  it('clears the contact when saved blank, turning online search off again', async () => {
    const cleared = await setSearchContact(ctx(w.admin), { contact: '   ' });
    expect(cleared).toEqual({ provider: 'musicbrainz', active: null, stored: null });
    expect((await resolveProvider(w.db, NO_ENV)).kind).toBe('not_configured');
    const rows = await w.db.select().from(activityEvents);
    expect(rows.some((r) => r.verb === 'settings.search_contact_cleared')).toBe(true);
  });
});
