/** Musical key helpers (spec 04, "Musical key format"). Keys are plain text such as `G`, `F#m`, `Bb`. */
export const KEY_PATTERN = /^[A-G](#|b)?m?$/;

export function isValidKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/** `G` → "G Major", `F#m` → "F# Minor". No enharmonic conversion: `F#` and `Gb` stay distinct. */
export function formatKey(key: string): string {
  return isValidKey(key) ? (key.endsWith('m') ? `${key.slice(0, -1)} Minor` : `${key} Major`) : key;
}

const WRITTEN_KEY = /^([A-Ga-g])\s?(#|b|♯|♭|sharp|flat)?\s?(m|M|min|minor|maj|major)?$/;

/**
 * A key the way people write it in a list, as the app stores it: `g` → `G`, `F# minor` → `F#m`,
 * `B♭ Major` → `Bb`. Text that is not a key comes back unchanged, for the validation to refuse.
 */
export function readKey(text: string): string {
  const value = text.trim();
  // "MINOR" and "Major" are words; a single letter keeps its case, because `m` is minor, `M` major.
  const match = WRITTEN_KEY.exec(value.replace(/[A-Za-z]{3,}/g, (word) => word.toLowerCase()));
  if (!match) return value;
  const [, note = '', sign = '', scale = ''] = match;
  const accidental = /^(#|♯|sharp)$/.test(sign) ? '#' : sign ? 'b' : '';
  return `${note.toUpperCase()}${accidental}${/^(m|min|minor)$/.test(scale) ? 'm' : ''}`;
}

const TONICS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** The 24 keys offered by the picker; anything else matching the pattern is accepted as free text. */
export const COMMON_KEYS: readonly string[] = [...TONICS, ...TONICS.map((t) => `${t}m`)];
