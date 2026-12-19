/*
  The Your day dial: a 24-hour ring (midnight at the top, clockwise) holding sleep and the fixed times of one day.
  Pure maths, so it is easy to test: drawing (block shapes, grips, ticks), touch (which handle or block a finger is
  on, which minute it points at) and the rules of a drag (15-minute steps, nothing overlaps).

  Everything is in the ring's own 300 × 300 box; the component scales it to the screen.
*/

export const BOX = 300;
export const C = BOX / 2;
/** the ring's centre line and half its thickness */
export const R = 121, HW = 14;
/** a thin gap between neighbouring blocks */
export const GAP = 1.6;
export const STEP = 15;
const DAY = 1440;
const TAU = Math.PI * 2;

export type End = "s" | "e";
/** One block on the ring. Sleep wraps past midnight; a fixed time stays inside its day. */
export interface DialItem { id: string; title: string; s: number; e: number; wraps: boolean }

const f1 = (n: number) => Math.round(n * 10) / 10;
const mod = (m: number) => ((m % DAY) + DAY) % DAY;

/** Minutes from s to e, going forward (a whole day when they meet). */
export const span = (s: number, e: number) => mod(e - s) || DAY;

/** Screen angle (radians, 0 = 3 o'clock) of a minute of the day. */
export const angleOf = (m: number) => (m / DAY) * TAU - Math.PI / 2;
export function pointAt(m: number, r: number): [number, number] {
  const a = angleOf(m);
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}
const minutesOfPx = (px: number) => (px / R / TAU) * DAY;

/** The 15-minute slots a block covers (0–95), added to `into`. */
export function slots(s: number, e: number, into = new Set<number>()): Set<number> {
  const n = span(s, e) / STEP;
  for (let i = 0; i < n; i++) into.add((Math.floor(s / STEP) + i) % (DAY / STEP));
  return into;
}

/** An arc along the ring's centre line from s to e (reversed for the bottom half, so a label on it reads upright). */
export function arcPath(s: number, e: number, r = R, reverse = false): string {
  const [x1, y1] = pointAt(reverse ? e : s, r), [x2, y2] = pointAt(reverse ? s : e, r);
  return `M ${f1(x1)} ${f1(y1)} A ${r} ${r} 0 ${span(s, e) > DAY / 2 ? 1 : 0} ${reverse ? 0 : 1} ${f1(x2)} ${f1(y2)}`;
}

/** Labels on the lower half of the ring run the other way, so they are never upside down. */
export function readsBackwards(s: number, e: number): boolean {
  const mid = mod(s + span(s, e) / 2);
  return mid > (DAY * 5) / 16 && mid < (DAY * 11) / 16;   // only the bottom; the sides read top to bottom like the hour labels
}

/** A block: a ring segment with rounded ends that stay inside its times (fully round when there is room). */
export function blockPath(s: number, e: number): string {
  const a1 = angleOf(s) + GAP / R, a2 = a1 + (span(s, e) / DAY) * TAU - (2 * GAP) / R;
  const ro = R + HW, ri = R - HW, k = Math.max(1.5, Math.min(HW, ((a2 - a1) * ri) / 2));
  const P = (a: number, r: number) => `${f1(C + r * Math.cos(a))} ${f1(C + r * Math.sin(a))}`;
  const o1 = a1 + k / ro, o2 = a2 - k / ro, i1 = a1 + k / ri, i2 = a2 - k / ri;
  const bo = o2 - o1 > Math.PI ? 1 : 0, bi = i2 - i1 > Math.PI ? 1 : 0;
  return `M ${P(o1, ro)} A ${ro} ${ro} 0 ${bo} 1 ${P(o2, ro)} A ${f1(k)} ${f1(k)} 0 0 1 ${P(a2, ro - k)} L ${P(a2, ri + k)} ` +
    `A ${f1(k)} ${f1(k)} 0 0 1 ${P(i2, ri)} A ${ri} ${ri} 0 ${bi} 0 ${P(i1, ri)} A ${f1(k)} ${f1(k)} 0 0 1 ${P(a1, ri + k)} ` +
    `L ${P(a1, ro - k)} A ${f1(k)} ${f1(k)} 0 0 1 ${P(o1, ro)} Z`;
}

/** The minute at the middle of a block's round end: where the sleep knobs sit. */
export const capOffset = minutesOfPx(HW + GAP);

/** Is the block long enough to show grips inside both ends without them meeting? */
export const roomForGrips = (s: number, e: number) => (span(s, e) / DAY) * TAU * R >= HW * 4;

/** How far a grip reaches in from its end of the block, in px: labels keep clear of this. */
export const GRIP_ROOM = 9;

/** A small quiet curve just inside each end, hinting that it drags. Shown on every block long enough to hold two. */
export function gripPaths(s: number, e: number): [string, string] {
  const a1 = angleOf(s) + GAP / R, a2 = a1 + (span(s, e) / DAY) * TAU - (2 * GAP) / R;
  if ((a2 - a1) * R < 18) return ["", ""];
  const inset = 3.5, gr = 6.5, sw = (Math.PI * 2) / 9;   // apex 3.5 px from the end, 40 degrees either side
  const one = (ca: number, dir: 1 | -1) => {
    const cx = C + R * Math.cos(ca), cy = C + R * Math.sin(ca), th = ca + (dir * Math.PI) / 2;
    const x1 = cx + gr * Math.cos(th - sw), y1 = cy + gr * Math.sin(th - sw), x2 = cx + gr * Math.cos(th + sw), y2 = cy + gr * Math.sin(th + sw);
    return `M ${f1(x1)} ${f1(y1)} A ${f1(gr)} ${f1(gr)} 0 0 1 ${f1(x2)} ${f1(y2)}`;
  };
  const d = (inset + gr) / R;
  return [one(a1 + d, -1), one(a2 - d, 1)];
}

/** The tick ring outside the blocks, as one path: every 15 minutes, longer on the hour, gaps where the hour labels go. */
export function ticksPath(): { minor: string; hour: string } {
  let minor = "", hour = "";
  for (let i = 0; i < DAY / STEP; i++) {
    if ([0, 24, 48, 72].some((k) => Math.min(Math.abs(i - k), 96 - Math.abs(i - k)) <= 2)) continue;
    const onHour = i % 4 === 0, [x1, y1] = pointAt(i * STEP, 141), [x2, y2] = pointAt(i * STEP, onHour ? 149 : 145);
    const seg = `M ${f1(x1)} ${f1(y1)} L ${f1(x2)} ${f1(y2)} `;
    if (onHour) hour += seg; else minor += seg;
  }
  return { minor, hour };
}

/**
 * The path a name runs along, so its letters sit centred on radius r. Text stands on its path (Android ignores
 * vertical centring on a text path), so the path is moved by about a third of the font size: inward where the letters
 * point outward, outward on the flipped bottom half.
 */
export function labelPath(s: number, e: number, r: number, fontSize: number, reverse: boolean): string {
  const lift = fontSize * 0.36;
  return arcPath(s, e, reverse ? r + lift : r - lift, reverse);
}

/** Where the four hour labels run, along the outer edge (font size 9). */
export const HOUR_LABELS = [0, 360, 720, 1080].map((m) => ({ m, d: labelPath(m - 80, m + 80, 145, 9, m === 720) }));

/** The exact minute a point on the ring points at. */
export function rawMinuteAt(x: number, y: number): number {
  let a = Math.atan2(y - C, x - C) + Math.PI / 2;
  if (a < 0) a += TAU;
  return (a / TAU) * DAY;
}
/** A minute to the nearest step. */
export const snap = (m: number) => mod(Math.round(m / STEP) * STEP);
/** The minute a point on the ring points at, to the nearest step. */
export const minuteAt = (x: number, y: number) => snap(rawMinuteAt(x, y));
/** The short way from one minute to another (−720 to 720). */
export const towards = (from: number, to: number) => mod(to - from + DAY / 2) - DAY / 2;

export type Hit = { kind: "handle"; id: string; end: End } | { kind: "block"; id: string } | null;

/** Where a handle can be grabbed: the sleep knobs, or a picked block's ends (pushed outward on short blocks). */
export function handlePoints(it: DialItem, sleepKnobs: boolean): { end: End; m: number }[] {
  if (sleepKnobs) return [{ end: "s", m: it.s + capOffset }, { end: "e", m: it.e - capOffset }];
  const roomy = roomForGrips(it.s, it.e), off = roomy ? capOffset : -minutesOfPx(8);
  return [{ end: "s", m: it.s + off }, { end: "e", m: it.e - off }];
}

/**
 * What a finger at (x, y) is on. Handles win over blocks, and the nearer handle wins, so even a 15-minute block can be
 * grabbed at either end. `handles` lists the items whose ends can be dragged right now.
 */
export function hitTest(x: number, y: number, items: DialItem[], handles: { item: DialItem; sleepKnobs: boolean }[]): Hit {
  let best: Hit = null, bestD = 24;
  for (const h of handles) for (const p of handlePoints(h.item, h.sleepKnobs)) {
    const [px, py] = pointAt(p.m, R), d = Math.hypot(x - px, y - py);
    if (d < bestD) { bestD = d; best = { kind: "handle", id: h.item.id, end: p.end }; }
  }
  if (best) return best;
  const r = Math.hypot(x - C, y - C);
  if (r < R - HW - 8 || r > R + HW + 8) return null;
  const m = minuteAt(x, y);
  // the block the finger is inside (to the nearest step), the shortest first so a small block sitting on a big one wins
  const inside = items.filter((it) => mod(m - it.s) < span(it.s, it.e) || mod(m - it.s) === 0).sort((a, b) => span(a.s, a.e) - span(b.s, b.e));
  return inside[0] ? { kind: "block", id: inside[0].id } : null;
}

export interface Limits { /** slots taken by everything else */ blocked: Set<number>; min: number; max: number }

/** Could the block be here? Only the slots it newly covers must be free, so data that already overlapped can still shrink. */
export function fits(it: DialItem, s: number, e: number, lim: Limits, was = slots(it.s, it.e)): boolean {
  const len = span(s, e);
  if (len < lim.min || len > lim.max) return false;
  if (!it.wraps && (e === 0 ? DAY : e) <= s) return false;   // a fixed time never runs past midnight
  for (const x of slots(s, e)) if (lim.blocked.has(x) && !was.has(x)) return false;
  return true;
}

/**
 * Move one end of a block toward the minute a finger points at, one step at a time, stopping at the first step that
 * would not fit (another block, too short or too long, past midnight). `stopped` says it ran into something.
 */
export function stepTo(it: DialItem, end: End, target: number, lim: Limits): { s: number; e: number; stopped: boolean } {
  const was = slots(it.s, it.e);
  let s = it.s, e = it.e;
  const cur = end === "s" ? s : e;
  const d = mod(target - cur + DAY / 2) - DAY / 2;   // the short way round
  const step = d > 0 ? STEP : -STEP;
  for (let n = 0; n < Math.abs(d) / STEP; n++) {
    const ns = end === "s" ? mod(s + step) : s, ne = end === "e" ? mod(e + step) : e;
    if (!fits(it, ns, ne === 0 && !it.wraps ? DAY : ne, lim, was)) return { s, e, stopped: true };
    s = ns; e = ne === 0 && !it.wraps ? DAY : ne;
  }
  return { s, e, stopped: false };
}

/** The first free hour on a day at or after `from` (for a new fixed time), or null when the day is full. */
export function firstFree(taken: Set<number>, from = 8 * 60, len = 60): { s: number; e: number } | null {
  for (let s = from; s + len <= DAY; s += STEP) {
    let ok = true;
    for (const x of slots(s, s + len)) if (taken.has(x)) { ok = false; break; }
    if (ok) return { s, e: s + len };
  }
  return null;
}
