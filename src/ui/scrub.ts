/* The time scrubber's maths. Pure, so it is easy to test; each function also runs on the UI thread. */

export const DAY = 1440;
/** px per minute along the ruler */
export const PX = 2;

export function wrapDay(m: number): number {
  "worklet";
  return ((m % DAY) + DAY) % DAY;
}

/** Where a throw lands: where the ruler would coast to at this speed, on the nearest step. v = minutes per second. */
export function landing(x: number, v: number, step: number): number {
  "worklet";
  // capped, so a flick spins it hours, never days; a hand that stopped before letting go throws nothing
  const perFrame = Math.min(14, Math.max(-14, v / 60));
  return Math.round((x + perFrame * 21) / step) * step;
}

/** The same time of day, on the turn of the dial nearest to x: 23:30 → 0:30 moves one hour on, not 23 back. */
export function nearestTurn(x: number, m: number): number {
  "worklet";
  return m + Math.round((x - m) / DAY) * DAY;
}

/** Every tick in the window as one path: tall at the centre, shorter toward the edges, like a dial seen from the front. */
export function tickPath(pos: number, w: number, lo = -1e9, hi = 1e9): string {
  "worklet";
  const half = w / 2;
  const span = half / PX + 5;
  let d = "";
  for (let m = Math.ceil((pos - span) / 5) * 5; m <= pos + span; m += 5) {
    if (m < lo || m > hi) continue;   // a duration has no ticks before 0 or past its end
    const x = (m - pos) * PX;
    const t = wrapDay(m);
    const len = t % 60 === 0 ? 25 : t % 15 === 0 ? 17 : 10;
    const f = Math.max(0, 1 - (x / half) * (x / half));
    d += `M${(half + x).toFixed(1)} 9v${(len * (0.55 + 0.45 * f)).toFixed(1)}`;
  }
  return d;
}

/** The four digits shown for a minute of the day. The first is 0 when there is nothing to show there. */
export function digitsOf(pos: number, h12: boolean): [number, number, number, number, boolean] {
  "worklet";
  const t = wrapDay(Math.round(pos));
  const h24 = Math.floor(t / 60);
  const h = h12 ? h24 % 12 || 12 : h24;
  const m = t % 60;
  return [Math.floor(h / 10), h % 10, Math.floor(m / 10), m % 10, h24 >= 12];
}
