import type { Env } from '@/config/env';
import { recordActivity } from '@/lib/activity';
import { requireActor, type Actor } from '@/lib/authz';
import type { Clock } from '@/lib/clock';
import type { Db } from '@/lib/db/types';
import {
  CONTACT_SETTING_KEY,
  effectiveContact,
  parseContact,
  type ContactSource,
} from '@/lib/metadata/contact';
import { defineOperation } from '@/lib/operations';
import { DomainError } from '@/lib/result';
import { deleteSetting, getSetting, setSetting } from '@/lib/settings';
import type { SearchContactInput } from './validation';

export interface SettingsCtx {
  db: Db;
  clock: Clock;
  actor: Actor | null;
  env: Pick<Env, 'MUSIC_SEARCH_PROVIDER' | 'MUSICBRAINZ_CONTACT'>;
}

export const OPS = {
  getSearch: defineOperation({ name: 'settings.getSearch', role: 'admin', fr: 'FR-14' }),
  setSearchContact: defineOperation({
    name: 'settings.setSearchContact',
    role: 'admin',
    fr: 'FR-14',
  }),
} as const;

export interface SearchSettings {
  /** `none` means online search is switched off by the server environment (BR-14.9). */
  provider: 'musicbrainz' | 'none';
  /** The contact in use right now, and where it comes from; null = online search is not set up. */
  active: { contact: string; source: ContactSource } | null;
  /** What an admin saved in the app (may be unused when the environment value wins). */
  stored: string | null;
}

export async function getSearchSettings(ctx: SettingsCtx): Promise<SearchSettings> {
  requireActor(ctx.actor, OPS.getSearch.role);
  const stored = await getSetting(ctx.db, CONTACT_SETTING_KEY);
  return {
    provider: ctx.env.MUSIC_SEARCH_PROVIDER,
    active: effectiveContact(ctx.env.MUSICBRAINZ_CONTACT, stored),
    stored,
  };
}

/** Save (or, when blank, clear) the contact used in the MusicBrainz User-Agent. */
export async function setSearchContact(
  ctx: SettingsCtx,
  input: SearchContactInput,
): Promise<SearchSettings> {
  const actor = requireActor(ctx.actor, OPS.setSearchContact.role);
  const raw = input.contact.trim();

  if (raw) {
    const checked = parseContact(raw);
    if (!checked.ok) {
      throw new DomainError('VALIDATION', checked.error, {
        fieldErrors: { contact: [checked.error] },
      });
    }
    await ctx.db.transaction(async (tx) => {
      await setSetting(
        tx as unknown as Db,
        ctx.clock,
        CONTACT_SETTING_KEY,
        checked.value,
        actor.userId,
      );
      await recordActivity(tx as unknown as Db, ctx.clock, actor, {
        verb: 'settings.search_contact_set',
        entityType: 'settings',
        summary: (name) => `${name} set the contact for online song search`,
      });
    });
  } else {
    await ctx.db.transaction(async (tx) => {
      await deleteSetting(tx as unknown as Db, CONTACT_SETTING_KEY);
      await recordActivity(tx as unknown as Db, ctx.clock, actor, {
        verb: 'settings.search_contact_cleared',
        entityType: 'settings',
        summary: (name) => `${name} removed the contact for online song search`,
      });
    });
  }
  return getSearchSettings(ctx);
}
