import { describe, expect, it } from 'vitest';
import { AVATARS, AVATAR_KEYS, AVATAR_SIZE, findAvatar, pixelRuns } from './index';

describe('built-in profile pictures', () => {
  it('has unique keys and labels', () => {
    expect(new Set(AVATAR_KEYS).size).toBe(AVATARS.length);
    expect(new Set(AVATARS.map((a) => a.label)).size).toBe(AVATARS.length);
    expect(AVATARS.length).toBeGreaterThanOrEqual(8);
  });

  it.each(AVATARS.map((a) => [a.key, a] as const))('%s is a 16 x 16 drawing', (_key, avatar) => {
    expect(avatar.key).toMatch(/^[a-z][a-z-]{1,38}$/); // fits band_members.avatar (40 characters)
    expect(avatar.rows).toHaveLength(AVATAR_SIZE);
    for (const row of avatar.rows) expect(row).toMatch(/^[#.]{16}$/);
    // Not empty, and not a filled square either.
    const ink = avatar.rows.join('').replaceAll('.', '').length;
    expect(ink).toBeGreaterThan(20);
    expect(ink).toBeLessThan(160);
  });

  it('finds a picture by key and nothing for unknown or empty keys', () => {
    expect(findAvatar('drums')?.label).toBe('Drums');
    expect(findAvatar('unknown')).toBeUndefined();
    expect(findAvatar(null)).toBeUndefined();
    expect(findAvatar('')).toBeUndefined();
  });

  it('turns a drawing into runs that cover exactly its ink', () => {
    for (const avatar of AVATARS) {
      const runs = pixelRuns(avatar);
      const covered = runs.reduce((sum, run) => sum + run.width, 0);
      expect(covered).toBe(avatar.rows.join('').replaceAll('.', '').length);
      for (const run of runs) {
        expect(avatar.rows[run.y]?.slice(run.x, run.x + run.width)).toBe('#'.repeat(run.width));
      }
    }
  });
});
