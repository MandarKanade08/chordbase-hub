export type Sleep = (ms: number) => Promise<void>;
export const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Keeps outbound calls at least `minGapMs` apart (MusicBrainz asks for about one request per
 * second). Callers reserve consecutive slots, so concurrent callers queue instead of bursting.
 */
export function createSpacer(minGapMs: number, sleep: Sleep = realSleep, now = Date.now) {
  let nextFree = 0;
  return async function wait(): Promise<void> {
    const current = now();
    const start = Math.max(current, nextFree);
    nextFree = start + minGapMs;
    if (start > current) await sleep(start - current);
  };
}

/**
 * Stops hammering a failing service: after `threshold` failures in a row it refuses calls for
 * `cooldownMs`, then lets one trial through (BR-14.8).
 */
export function createBreaker(opts: { threshold: number; cooldownMs: number; now?: () => number }) {
  const now = opts.now ?? Date.now;
  let failures = 0;
  let openUntil = 0;
  return {
    canRequest(): boolean {
      return now() >= openUntil;
    },
    success(): void {
      failures = 0;
      openUntil = 0;
    },
    failure(): void {
      failures += 1;
      if (failures >= opts.threshold) openUntil = now() + opts.cooldownMs;
    },
  };
}
