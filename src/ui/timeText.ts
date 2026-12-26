/*
  A time typed by hand: what the box shows while the digits come in, which minute of the day they mean, and what a new
  start or end does to the time it belongs to. Pure, so it is easy to test.
*/

const DAY = 1440, HALF = 720;

/** Could these digits be a time, or the beginning of one? ("18" and "3": yes, on the way to 18:30) */
const fits = (h: string, m: string) => /^\d{1,2}$/.test(h) && m.length <= 2 && (Number(h) <= 23 ? !(Number(m[0]) > 5) : h === "24" && !Number(m));

/**
 * What the box shows after a key: the digits typed, and a colon that comes by itself ("930" is 9:30, "1830" is 18:30).
 * A key that can't belong to a time does nothing. On a 12-hour clock three digits are read as 1:23 first, not 12:3.
 */
export function typeTime(raw: string, before: string, h12: boolean): string {
  const t = raw.replace(/[^\d]+/g, ":").replace(/^:/, ""), at = t.indexOf(":");
  if (at >= 0) {
    const h = t.slice(0, at), m = t.slice(at).replace(/:/g, "");
    if (!m) return !fits(h, "") ? before : raw.length > before.length ? `${h}:` : h;   // a colon they typed stays; one left over goes
    if (h.length === 1 && m.length === 3 && fits(h + m[0], m.slice(1))) return `${h}${m[0]}:${m.slice(1)}`;   // 1:23 and a 0: 12:30
    return fits(h, m) ? `${h}:${m}` : before;
  }
  if (t.length < 2 || (t.length === 2 && fits(t, ""))) return t;
  const long = [t.slice(0, 2), t.slice(2)], short = [t[0], t.slice(1)];
  const [h, m] = (h12 && t.length === 3 && t[0] !== "0" ? [short, long] : [long, short]).find(([a, b]) => b && fits(a, b)) ?? [];
  return h ? `${h}:${m}` : before;
}

/** Is it a whole time that no other digit could change? Then it can be taken in at once. */
export function isWhole(text: string, h12: boolean): boolean {
  const [h, m = ""] = text.split(":");
  if (m.length < 2) return false;
  return h.length === 2 || !fits(h + m[0], m[1]) || (h12 && Number(h + m[0]) > 12);
}

/**
 * The minute of the day it means, or null when there is no time in it yet; the end of the day (24:00) is 1440. An hour
 * alone is that hour, and "18:3" is 18:30. `pm` says which half of the day on a 12-hour clock; 13 and up need no help.
 */
export function readTime(text: string, h12: boolean, pm: boolean): number | null {
  const [h, m = ""] = text.split(":"), hour = Number(h);
  if (!h) return null;
  return (h12 && hour >= 1 && hour <= 12 ? (hour % 12) + (pm ? 12 : 0) : hour) * 60 + Number(m.padEnd(2, "0"));
}

/** Hours on the day they start, in minutes from its 0:00. The end is over 1440 when it is the next day: 21:00 to 1:00 is 1260 to 1500. */
export interface Span { start: number; end: number }

/**
 * Where a new time comes from: a finger on a ruler, digits that can mean both halves of the day ("5"), or digits that
 * mean one time only (AM or PM was pressed, or 13 and up).
 */
export type How = "dragged" | "typed" | "exact";

/** A time that runs past midnight is no longer than this, unless a finger drags it there: 9:00 to 1:00 is more likely a slip. */
const LONGEST_NIGHT = 16 * 60;

const mod = (m: number) => ((m % DAY) + DAY) % DAY;
/** Minutes from one time of the day until the clock next shows the other (a whole day when they are the same). */
const until = (from: number, to: number) => mod(to - from) || DAY;
/** The same hours, on the day they start. */
export const onDay = (t: Span): Span => { const start = mod(t.start); return { start, end: start + t.end - t.start }; };

/**
 * A new start. The end stays where it is, unless it would come first or be most of a day away: then the whole time moves
 * and keeps its length. With `keep` it always keeps its length.
 */
export function startAt(t: Span, v: number, keep = false): Span {
  const start = v % DAY, left = until(start, t.end);
  if (!keep && (t.end <= DAY ? start < t.end : left < LONGEST_NIGHT)) return { start, end: start + left };
  return { start, end: start + t.end - t.start };
}

/**
 * A new end; 0:00 is the end of the day. One that comes before the start is the next time the clock shows it: 21:00 to
 * 1:00 is four hours. Typed digits can mean both halves of the day, so it is the nearer one (from 13:00 to "5" is
 * 17:00). When that would last most of a day, or a finger drags the end back past the start, the whole time moves and
 * keeps its length.
 */
export function endAt(t: Span, v: number, how: How = "dragged"): Span {
  const len = t.end - t.start, end = v % DAY || DAY;
  if (how === "dragged") {
    const to = t.end + mod(end - t.end + HALF) - HALF;   // the short way round
    return to > t.start ? { start: t.start, end: Math.min(to, t.start + DAY) } : onDay({ start: to - len, end: to });
  }
  if (end > t.start) return { start: t.start, end };
  const next = how === "typed" ? Math.min(until(t.start, end), until(t.start, end + HALF)) : until(t.start, end);
  return next < LONGEST_NIGHT ? { start: t.start, end: t.start + next } : onDay({ start: end - len, end });
}

/** A time shorter than this isn't worth starting: it goes to the next free place instead. */
const SHORTEST = 15;

/** Minutes between two times of the day, the shorter way round midnight. */
const apart = (a: number, b: number) => { const d = mod(a - b); return Math.min(d, DAY - d); };

/** The free place nearest to `v` for `len` minutes, starting on the same day. Null when nothing that long is free. */
export function nearestFree(free: Span[], v: number, len: number): Span | null {
  return free.filter((f) => f.end - f.start >= len)
    .flatMap((f) => [Math.min(Math.max(v, f.start), f.end - len), f.end - len, f.start].filter((start) => start < DAY).map((start) => ({ start, end: start + len })))
    .reverse().sort((a, b) => apart(a.start, v) - apart(b.start, v))[0] ?? null;   // reversed: of two that are as near, the later one
}
/** The same, but where nothing that long is free it fills the nearest free stretch. */
function nearestRoom(free: Span[], v: number, len: number): Span | null {
  const off = (f: Span) => Math.max(f.start - v, v - f.end, 0);
  return nearestFree(free, v, len) ?? free.filter((f) => f.end - f.start >= SHORTEST).sort((a, b) => off(a) - off(b))[0] ?? null;
}

/**
 * A new start where some of the day is booked. It keeps its length, or as much of it as fits; a booked start goes to the
 * nearest free time. With `keepEnd` the end stays where it is, and the start stops at what is booked before it.
 */
export function placeStart(t: Span, v: number, free: Span[], keepEnd = false): Span | null {
  const want = startAt(t, v, !keepEnd), before = keepEnd && !mod(want.end - t.end) && free.find((f) => f.start < want.end && want.end <= f.end);
  if (before) return { start: Math.max(want.start, before.start), end: want.end };
  const here = free.find((f) => f.start <= want.start && want.start + SHORTEST <= f.end);
  return here ? { start: want.start, end: Math.min(want.end, here.end) } : nearestRoom(free, want.start, t.end - t.start);
}

/**
 * A new end. It stops at the next thing that is booked. Dragged well past that, the whole time goes to the free place
 * behind it, and an end before the start moves the whole time too.
 */
export function placeEnd(t: Span, v: number, free: Span[], how: How = "dragged"): Span | null {
  const want = endAt(t, v, how), later = want.start === t.start, len = t.end - t.start;
  const here = free.find((f) => f.start <= t.start && t.start < f.end), stay = here ? { start: t.start, end: later ? Math.min(want.end, here.end) : here.end } : null;
  const moved = nearestRoom(free, mod(want.end - len), len);
  if (!stay || !moved) return stay ?? moved;
  return (how !== "dragged" && later) || apart(stay.end, want.end) <= apart(moved.end, want.end) ? stay : moved;
}

/** A typed time that isn't allowed can mean the other half of the day ("11" for a bedtime is 23:00); else the nearest that is. */
export function allowed(v: number, settle: (m: number) => number): number {
  const other = (v + HALF) % DAY;
  return settle(v) !== v % DAY && settle(other) === other ? other : settle(v);
}
