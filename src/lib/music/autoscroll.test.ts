import { describe, expect, it } from 'vitest';
import {
  HAND_SCROLL_TOLERANCE,
  MAX_STEP_MS,
  SCROLL_SPEEDS,
  fitSpeed,
  scrollStep,
  startScroll,
} from './autoscroll';

/**
 * Run the scroll for `seconds` at a steady frame rate on a page that puts itself where it is told,
 * rounded the way a display with the given scaling rounds. Returns how far the page moved.
 */
function run(pixelsPerSecond: number, seconds: number, framesPerSecond: number, scaling = 1) {
  const snap = (y: number) => Math.round(y * scaling) / scaling;
  let page = 0;
  let state = startScroll(1000, page);
  const frame = 1000 / framesPerSecond;
  for (let now = 1000 + frame; now <= 1000 + seconds * 1000 + 0.001; now += frame) {
    state = scrollStep(state, now, page, pixelsPerSecond);
    page = snap(state.position);
  }
  return page;
}

describe('auto-scroll arithmetic (BR-18.7)', () => {
  it('offers ten speeds, each faster than the one before', () => {
    expect(SCROLL_SPEEDS).toHaveLength(10);
    expect([...SCROLL_SPEEDS].sort((a, b) => a - b)).toEqual([...SCROLL_SPEEDS]);
    expect(new Set(SCROLL_SPEEDS).size).toBe(10);
  });

  it.each([144, 60, 30, 10, 5])('moves speed x time at %i frames a second', (fps) => {
    for (const speed of SCROLL_SPEEDS) {
      expect(run(speed, 10, fps)).toBeCloseTo(speed * 10, 0);
    }
  });

  it.each([1.25, 1.5, 1.75, 2, 2.625])(
    'keeps its speed on a display scaled %f times',
    (scaling) => {
      // The slowest speed is the hardest: a tenth of a pixel per frame.
      for (const speed of [SCROLL_SPEEDS[0], SCROLL_SPEEDS[5], SCROLL_SPEEDS[9]]) {
        const moved = run(speed, 10, 60, scaling);
        expect(Math.abs(moved - speed * 10)).toBeLessThanOrEqual(1);
      }
    },
  );

  it('does not jump after a long gap (a tab that was in the background)', () => {
    const state = scrollStep(startScroll(0, 100), 60_000, 100, 64);
    expect(state.position).toBeCloseTo(100 + (64 * MAX_STEP_MS) / 1000, 6);
    expect(state.last).toBe(60_000);
  });

  it('never scrolls backwards, even if the clock does', () => {
    expect(scrollStep({ last: 5000, position: 40.5 }, 4000, 40, 64)).toEqual({
      last: 4000,
      position: 40.5,
    });
  });

  it('carries on from where the member scrolled to by hand', () => {
    const state = { last: 0, position: 300.4 };
    // Rounding by the browser is not a hand scroll.
    expect(scrollStep(state, 100, 300, 20).position).toBeCloseTo(302.4, 6);
    expect(scrollStep(state, 100, 300.4 + HAND_SCROLL_TOLERANCE, 20).position).toBeCloseTo(
      302.4,
      6,
    );
    // Dragged far down, or back up to repeat a part: continue from there.
    expect(scrollStep(state, 100, 900, 20).position).toBeCloseTo(902, 6);
    expect(scrollStep(state, 100, 0, 20).position).toBeCloseTo(2, 6);
  });
});

describe('fitSpeed (BR-18.12)', () => {
  it('spreads the distance over the length of the song', () => {
    expect(fitSpeed(1700, 170)).toBe(10);
    expect(fitSpeed(900, 225)).toBe(4);
  });

  it('is zero when there is nothing to scroll or no length to go by', () => {
    for (const [distance, seconds] of [
      [0, 100],
      [-50, 100],
      [100, 0],
      [100, -1],
      [Number.NaN, 100],
      [100, Number.NaN],
    ] as const) {
      expect(fitSpeed(distance, seconds)).toBe(0);
    }
  });

  it('reaches the end of the sheet when the song ends, at any frame rate', () => {
    // A sheet 3 400 px taller than the screen and a song of 3:45: after 225 s the page has
    // travelled the whole distance, to within a pixel (AC-18.8).
    const speed = fitSpeed(3400, 225);
    for (const framesPerSecond of [5, 30, 60, 144]) {
      let state = startScroll(0, 0);
      const frame = 1000 / framesPerSecond;
      for (let now = frame; now <= 225_000 + 0.5; now += frame) {
        state = scrollStep(state, now, state.position, speed);
      }
      expect(Math.abs(state.position - 3400)).toBeLessThan(1);
    }
  });
});
