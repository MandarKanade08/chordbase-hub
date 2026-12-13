/**
 * Band-time-zone helpers (spec 01 X-9): dates are stored in UTC and shown, and typed, in the
 * band's time zone. Built on Intl only, so there is no date library to vet or update.
 */

const LOCAL_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function partsIn(timeZone: string, instant: Date): Parts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const found: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') found[part.type] = Number(part.value);
  }
  return {
    year: found.year ?? 0,
    month: found.month ?? 0,
    day: found.day ?? 0,
    hour: found.hour ?? 0,
    minute: found.minute ?? 0,
    second: found.second ?? 0,
  };
}

/** Offset (ms) of `timeZone` from UTC at the given instant. */
function offsetAt(timeZone: string, instant: Date): number {
  const p = partsIn(timeZone, instant);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Turn a wall-clock time typed in `timeZone` ("2026-12-12T19:00", as a datetime-local input
 * posts it) into the UTC instant. Returns null for text that is not a real date and time.
 * A time that does not exist (spring-forward gap) moves forward; a repeated one (clocks going back) takes the later, standard-time one.
 */
export function zonedToUtc(local: string, timeZone: string): Date | null {
  const match = LOCAL_PATTERN.exec(local.trim());
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map((v) => Number(v ?? 0)) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(guess);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  // The zone's offset a day earlier and a day later bracket any daylight-saving change near this
  // time. Each gives a candidate instant; a candidate is right if it reads back as the time typed.
  const DAY = 24 * 60 * 60 * 1000;
  const before = guess - offsetAt(timeZone, new Date(guess - DAY));
  const after = guess - offsetAt(timeZone, new Date(guess + DAY));
  const readsBack = (instant: number) => {
    const p = partsIn(timeZone, new Date(instant));
    return (
      p.year === year &&
      p.month === month &&
      p.day === day &&
      p.hour === hour &&
      p.minute === minute
    );
  };
  const valid = [before, after].filter(readsBack);
  // One reading: the usual case. Two: the hour repeats when clocks go back, and the later one is
  // taken. None: the time is skipped when clocks go forward, and it moves forward by the gap,
  // which is what the offset from before the change gives.
  return new Date(valid.length > 0 ? Math.max(...valid) : before);
}

/** `YYYY-MM-DDTHH:mm` in `timeZone`, the value a datetime-local input expects. */
export function utcToZonedInput(instant: Date, timeZone: string): string {
  const p = partsIn(timeZone, instant);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}`;
}

/** Human date and time in the band's zone, e.g. "Fri, 12 Dec 2026, 19:00". */
export function formatEventTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instant);
}
