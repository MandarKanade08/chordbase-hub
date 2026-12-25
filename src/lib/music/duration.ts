// A song's length (FR-03, BR-03.13): stored as whole seconds, typed and shown as minutes and
// seconds. Pure functions, shared by the forms, the setlist total and the play view.

/** Two hours: longer than any medley, short enough to catch "345" typed for "3:45". */
export const DURATION_MAX_SECONDS = 2 * 60 * 60;

const MINUTES_ONLY = /^(\d{1,3})$/;
const MINUTES_SECONDS = /^(\d{1,3}):([0-5]\d)$/;
const HOURS_MINUTES_SECONDS = /^(\d):([0-5]\d):([0-5]\d)$/;

/**
 * What a member types into seconds: `3:45` → 225, `1:02:03` → 3723, and a bare number is minutes
 * (`4` → 240). `null` for anything else; the range is checked by the caller.
 */
export function parseDuration(text: string): number | null {
  const value = text.trim();
  const minutes = MINUTES_ONLY.exec(value);
  if (minutes) return Number(minutes[1]) * 60;
  const short = MINUTES_SECONDS.exec(value);
  if (short) return Number(short[1]) * 60 + Number(short[2]);
  const long = HOURS_MINUTES_SECONDS.exec(value);
  if (long) return Number(long[1]) * 3600 + Number(long[2]) * 60 + Number(long[3]);
  return null;
}

const two = (n: number) => String(n).padStart(2, '0');

/** 225 → `3:45`, 3723 → `1:02:03`. */
export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}

/**
 * For a spreadsheet: always hours, minutes and seconds (`0:03:45`). A bare `3:45` would be read
 * there as a quarter to four in the morning; this form is read as a length of time and adds up.
 */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 3600)}:${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`;
}

/** A total, rounded to whole minutes: 2040 → `34 min`, 3900 → `1 h 5 min`. Never less than a minute. */
export function formatMinutes(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export interface DurationTotal {
  /** Sum of the lengths that are known. */
  seconds: number;
  /** How many entries have a length. */
  known: number;
  /** How many have none: the total is then a lower bound. */
  unknown: number;
}

/** Add up lengths; entries without one are counted, not guessed. */
export function sumDurations(values: readonly (number | null | undefined)[]): DurationTotal {
  let seconds = 0;
  let known = 0;
  for (const value of values) {
    if (typeof value === 'number' && value > 0) {
      seconds += value;
      known += 1;
    }
  }
  return { seconds, known, unknown: values.length - known };
}

/**
 * The total as a member reads it: `34 min`, or `over 34 min` while some entries have no length
 * (the sum is then a lower bound). `null` when no entry has one: there is nothing to say.
 */
export function describeTotal(total: DurationTotal): string | null {
  if (total.known === 0) return null;
  const base = formatMinutes(total.seconds);
  return total.unknown === 0 ? base : `over ${base}`;
}
