// The arithmetic of the play view's auto-scroll (BR-18.7), kept apart from the browser so it can
// be tested: how far to have moved for the time that has passed.

/** Scroll speeds in pixels per second; the control shows them as 1 to 10. */
export const SCROLL_SPEEDS = [6, 9, 12, 16, 20, 26, 32, 40, 50, 64] as const;

/**
 * The longest stretch of time one step may account for. A slow device still scrolls at the right
 * speed (down to 4 frames a second); a tab that was in the background for a minute does not jump
 * a minute's worth when it comes back.
 */
export const MAX_STEP_MS = 250;

/**
 * How far the page may be from where the scroll last put it before that counts as the member
 * having scrolled by hand. Browsers round positions to device pixels, so a little is normal.
 */
export const HAND_SCROLL_TOLERANCE = 2;

/**
 * The speed, in pixels per second, at which a sheet reaches its end when the song does
 * (BR-18.12): the distance still to travel from the top, spread over the song's length. Zero
 * when there is nothing to scroll or no length to go by.
 */
export function fitSpeed(distance: number, seconds: number): number {
  if (!(distance > 0) || !(seconds > 0)) return 0;
  return distance / seconds;
}

export interface ScrollState {
  /** Time of the previous step, in milliseconds. */
  last: number;
  /** Where the page should be, in pixels. A fraction: it is never rounded here. */
  position: number;
}

export function startScroll(now: number, position: number): ScrollState {
  return { last: now, position };
}

/**
 * One step: where the page should be now. `actual` is where it is; if the member moved it by
 * hand, the scroll carries on from there instead of pulling the page back.
 *
 * The position is kept as an exact number and handed to the browser whole. Moving "one pixel at a
 * time" instead falls behind on displays whose scaling is not a whole number, where the browser
 * rounds every small step down.
 */
export function scrollStep(
  state: ScrollState,
  now: number,
  actual: number,
  pixelsPerSecond: number,
): ScrollState {
  const from = Math.abs(actual - state.position) > HAND_SCROLL_TOLERANCE ? actual : state.position;
  const elapsed = Math.min(Math.max(now - state.last, 0), MAX_STEP_MS);
  return { last: now, position: from + (pixelsPerSecond * elapsed) / 1000 };
}
