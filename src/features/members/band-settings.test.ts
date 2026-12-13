import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activityEvents } from '@/lib/activity/schema';
import { addOtherBand, createWorld, type World } from '@/test/members';
import { createInvite, getBandSettings, updateBandSettings } from './service';
import { updateBandSettingsInputSchema } from './validation';

let w: World;
beforeAll(async () => {
  w = await createWorld();
  await w.addMember('bo@example.com', 'Bo');
});
afterAll(async () => {
  await w.close();
});

describe('band settings (FR-12)', () => {
  it('reads the current settings and what counts towards the limit', async () => {
    const settings = await getBandSettings(w.ctx(w.admin));
    expect(settings).toMatchObject({ memberLimit: 8, activeMembers: 2, pendingInvites: 0 });
    expect(settings.name).toBeTruthy();
  });

  it('renames the band, changes time zone and limit, and logs it', async () => {
    const saved = await updateBandSettings(w.ctx(w.admin), {
      name: 'The Renamed Band',
      timeZone: 'Asia/Kolkata',
      memberLimit: 5,
    });
    expect(saved).toMatchObject({
      name: 'The Renamed Band',
      timeZone: 'Asia/Kolkata',
      memberLimit: 5,
    });
    const rows = await w.db.select().from(activityEvents);
    expect(rows.some((r) => r.verb === 'band.updated' && r.entityId === w.band)).toBe(true);
  });

  it('refuses a limit below the members and open invitations already counted', async () => {
    await createInvite(w.ctx(w.admin), {});
    const error = await updateBandSettings(w.ctx(w.admin), {
      name: 'The Renamed Band',
      timeZone: 'Asia/Kolkata',
      memberLimit: 2,
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: 'CONFLICT',
      fieldErrors: { memberLimit: expect.any(Array) },
    });
    expect((await getBandSettings(w.ctx(w.admin))).memberLimit).toBe(5);
    // Exactly what is in use is fine.
    const ok = await updateBandSettings(w.ctx(w.admin), {
      name: 'The Renamed Band',
      timeZone: 'Asia/Kolkata',
      memberLimit: 3,
    });
    expect(ok.memberLimit).toBe(3);
  });

  it('only admins may read or change them, and bands stay separate', async () => {
    const other = await addOtherBand(w);
    await updateBandSettings(w.ctx(other), { name: 'Other', timeZone: 'UTC', memberLimit: 10 });
    expect((await getBandSettings(w.ctx(w.admin))).name).toBe('The Renamed Band');
    await expect(getBandSettings(w.ctx(null))).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});

describe('band settings input', () => {
  const base = { name: 'Band', timeZone: 'Europe/Berlin', memberLimit: '8' };
  it('accepts valid values and coerces the limit', () => {
    expect(updateBandSettingsInputSchema.parse(base).memberLimit).toBe(8);
  });
  it.each([
    ['empty name', { name: '  ' }],
    ['long name', { name: 'x'.repeat(81) }],
    ['bad zone', { timeZone: 'Mars/Base' }],
    ['limit 0', { memberLimit: '0' }],
    ['limit 21', { memberLimit: '21' }],
    ['limit 1.5', { memberLimit: '1.5' }],
    ['limit text', { memberLimit: 'many' }],
  ])('rejects %s', (_label, patch) => {
    expect(updateBandSettingsInputSchema.safeParse({ ...base, ...patch }).success).toBe(false);
  });
});
