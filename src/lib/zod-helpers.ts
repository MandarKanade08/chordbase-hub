import { z } from 'zod';

/** Forms post empty strings for untouched optional fields: treat them as "not provided". */
export const blankToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/** Optional trimmed text with a length limit; blank means "not provided". */
export const optionalText = (max: number) =>
  z.preprocess(
    blankToUndefined,
    z.string().trim().max(max, `Use at most ${max} characters.`).optional(),
  );
