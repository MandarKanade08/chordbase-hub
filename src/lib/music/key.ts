/** Musical key helpers (spec 04, "Musical key format"). Keys are plain text such as `G`, `F#m`, `Bb`. */
export const KEY_PATTERN = /^[A-G](#|b)?m?$/;

export function isValidKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/** `G` → "G Major", `F#m` → "F# Minor". No enharmonic conversion: `F#` and `Gb` stay distinct. */
export function formatKey(key: string): string {
  return isValidKey(key) ? (key.endsWith('m') ? `${key.slice(0, -1)} Minor` : `${key} Major`) : key;
}

const TONICS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** The 24 keys offered by the picker; anything else matching the pattern is accepted as free text. */
export const COMMON_KEYS: readonly string[] = [...TONICS, ...TONICS.map((t) => `${t}m`)];
