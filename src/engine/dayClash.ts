import { addDays, dayKey } from "./time";
import type { Commitment, Profile } from "./types";

/*
  What is already booked in a week: sleep, work and fixed times, in 15-minute slots, with who owns each slot and on
  which days. Your day uses it to stop a block at its neighbours on every day it runs (not only the day on screen),
  and the store uses it so nothing is ever saved on top of something else.

  A time belongs to the day it starts on and may run past midnight: 21:00 to 1:00 is 1260 to 1500. So a day is looked at
  as a line of two days from its own 0:00, together with whatever still runs from the day before.

  Work does not count on rest days. A one-off fixed time counts on its own date; a weekly time on any of its weekdays.
  A whole day off is not a booking: it says something about the day, so it never overlaps sleep or anything else in it.
*/

const DAY = 1440, STEP = 15, N = DAY / STEP;

export interface Booking {
  id: string;
  title: string;
  /** the weekdays it starts on (0 = Sunday) */
  days: number[];
  /** a one-off on this date (yyyy-mm-dd); `days` then holds that date's weekday */
  date?: string;
  s: number;
  /** over 1440 when it ends the next day */
  e: number;
  /** sleep: every night, kept as two times of the day (23:00 and 7:00) */
  wraps: boolean;
}
type Time = Pick<Booking, "s" | "e" | "wraps">;

/** A day something could land on. With a date, one-offs count only on that date; without one, on any date. */
export interface Target { d: number; key?: string }

export interface Owner { id: string; title: string; days: number[]; date?: string }
/** 192 slots, each listing what is booked there: the days asked about, then the days after them */
export type Occ = Owner[][];

const weekdayOf = (key: string) => new Date(key + "T12:00").getDay();
const mod = (m: number) => ((m % DAY) + DAY) % DAY;

/** A time in minutes from the 0:00 of the day it starts on: sleep from 23:00 to 7:00 is 1380 to 1860. */
export function lineOf(x: Time): [number, number] {
  if (!x.wraps) return [x.s, x.e];
  const s = mod(x.s);
  return [s, s + (mod(x.e - s) || DAY)];
}
/** Every slot between two times, rounding outward (so 9:10–9:50 holds 9:00–10:00). */
export function slotsOf(s: number, e: number): number[] {
  const a = Math.floor(s / STEP);
  return Array.from({ length: Math.max(0, Math.ceil(e / STEP) - a) }, (_, i) => a + i);
}

/** The days work really happens: rest days never count. */
export const workDaysOf = (p: Pick<Profile, "workDays" | "restDays">) => p.workDays.filter((d) => !p.restDays.includes(d));

/** The fixed times that can still be in the way: every weekly one, and one-offs from today on. */
export const upcoming = (cms: Commitment[], now: number) => cms.filter((c) => !c.date || c.date >= dayKey(now));

/** Does it take the whole day (a day off, a sick day)? */
export const isWholeDay = (c: Pick<Commitment, "start" | "end">) => c.start <= 0 && c.end >= DAY;

/** Everything booked, as one list: sleep, work, then fixed times (without whole days off). */
export function bookings(p: Pick<Profile, "sleep" | "wake" | "workDays" | "workStart" | "workEnd" | "restDays">, cms: Commitment[], names = { sleep: "Sleep", work: "Work" }): Booking[] {
  const out: Booking[] = [{ id: "sleep", title: names.sleep, days: [0, 1, 2, 3, 4, 5, 6], s: p.sleep % DAY, e: p.wake, wraps: true }];
  const wd = workDaysOf(p);
  if (wd.length && p.workEnd > p.workStart) out.push({ id: "work", title: names.work, days: wd, s: p.workStart, e: p.workEnd, wraps: false });
  for (const c of cms) if (!isWholeDay(c)) out.push({ id: c.id, title: c.title, days: c.date ? [weekdayOf(c.date)] : c.days, date: c.date, s: c.start, e: c.end, wraps: false });
  return out;
}

/** The targets of a booking: its weekdays, or its one date. */
export const targetsOf = (b: Pick<Booking, "days" | "date">): Target[] => (b.date ? [{ d: weekdayOf(b.date), key: b.date }] : b.days.map((d) => ({ d })));

/** Does a booking start on this target? */
export function on(b: Booking, t: Target): boolean {
  if (!b.days.includes(t.d)) return false;
  return !b.date || !t.key || b.date === t.key;
}

/** The target `k` days later. */
const later = (t: Target, k: number): Target => (k ? { d: (t.d + k + 7) % 7, ...(t.key ? { key: dayKey(addDays(new Date(t.key + "T12:00").getTime(), k)) } : {}) } : t);

interface Hit { s: number; e: number; /** the day it starts on */ d: number }
/** When a booking is there around a target, in minutes from the target's 0:00: it may have started the day before, or start the day after. */
function around(b: Booking, t: Target): Hit[] {
  const [s, e] = lineOf(b);
  return [-1, 0, 1].flatMap((k) => { const day = later(t, k); return on(b, day) ? [{ s: s + k * DAY, e: e + k * DAY, d: day.d }] : []; });
}
const shared = (a: { s: number; e: number }, b: { s: number; e: number }) => Math.max(0, Math.min(a.e, b.e) - Math.max(a.s, b.s));

/** Minutes a booking takes of a time that starts on this target. */
export function overlapOn(b: Booking, x: Time, t: Target): number {
  const [s, e] = lineOf(x);
  return around(b, t).reduce((n, h) => n + shared(h, { s, e }), 0);
}

/** The part of a booking that started the day before and still runs in the morning of this one, in minutes from 0:00 (sleep shows as a whole). */
export const tailOn = (b: Booking, t: Target) => (!b.wraps && on(b, later(t, -1)) ? Math.max(0, b.e - DAY) : 0);

/**
 * The weekdays to name for a booking that is there on any of these days (or in the way of a time on them): the days it
 * starts on, or for sleep, which is there every night, the days asked about.
 */
export function daysOn(b: Booking, targets: Target[], x: { s: number; e: number } = { s: 0, e: DAY }): number[] {
  return [...new Set(targets.flatMap((t) => around(b, t).filter((h) => shared(h, x)).map((h) => (b.wraps ? t.d : h.d))))];
}

/** Who holds each slot on any of these days and the days after them, leaving out `except`. */
export function occupancy(all: Booking[], targets: Target[], except?: string | null): Occ {
  const o: Occ = Array.from({ length: 2 * N }, () => []);
  for (const b of all) {
    if (b.id === except) continue;
    const at = new Map<number, Set<number>>();
    for (const t of targets) for (const h of around(b, t)) for (const i of slotsOf(h.s, h.e)) if (i >= 0 && i < 2 * N) at.set(i, (at.get(i) ?? new Set()).add(b.wraps ? t.d : h.d));
    for (const [i, days] of at) o[i].push({ id: b.id, title: b.title, days: [...days], date: b.date });
  }
  return o;
}

/**
 * What is free between everything booked on any of these days, in order and to the minute. Free time that starts on the day
 * itself may run on into the night after it, so its end can be over 1440.
 */
export function freeOn(all: Booking[], targets: Target[]): { start: number; end: number }[] {
  const busy = all.flatMap((b) => targets.flatMap((t) => around(b, t))).filter((h) => h.e > 0).sort((a, b) => a.s - b.s);
  const out: { start: number; end: number }[] = [];
  let at = 0;
  for (const h of [...busy, { s: 2 * DAY, e: 2 * DAY }]) { if (h.s > at && at < DAY) out.push({ start: at, end: Math.min(h.s, 2 * DAY) }); at = Math.max(at, h.e); }
  return out;
}

/** What to draw of a booking on these days: all of it, or only what is left of it in the morning when it starts the day before. */
export function partOn(b: Booking, targets: Target[]): { s: number; e: number } | null {
  if (targets.some((t) => on(b, t))) return { s: b.s, e: b.e };
  const left = Math.max(0, ...targets.map((t) => tailOn(b, t)));
  return left ? { s: 0, e: left } : null;
}

export interface Clash { a: Booking; b: Booking; minutes: number; /** the days to name for `a` */ days: number[]; /** the days of `b` it happens on */ at: number[] }

/** What a booking would sit on top of, and on which days. */
export function clashesOf(x: Booking, all: Booking[]): Clash[] {
  const targets = targetsOf(x), [s, e] = lineOf(x), out: Clash[] = [];
  for (const b of all) {
    if (b.id === x.id) continue;
    const hits = targets.map((t) => ({ d: t.d, m: overlapOn(b, x, t) })).filter((h) => h.m > 0);
    if (hits.length) out.push({ a: b, b: x, minutes: Math.max(...hits.map((h) => h.m)), days: daysOn(b, targets, { s, e }), at: hits.map((h) => h.d) });
  }
  return out;
}

/** Overlapping pairs of which one (not sleep, it is there every night) starts on this day, the earlier-starting first in each pair. */
export function clashesOn(all: Booking[], t: Target): Clash[] {
  const order = [...all].sort((a, b) => (a.wraps ? -1 : b.wraps ? 1 : a.s - b.s)), out: Clash[] = [];
  const of = (x: Booking, other: Booking) => (!x.wraps && on(x, t) ? overlapOn(other, x, t) : 0);
  order.forEach((a, i) => order.slice(i + 1).forEach((b) => {
    const minutes = Math.max(of(a, b), of(b, a));
    if (minutes) out.push({ a, b, minutes, days: [t.d], at: [t.d] });
  }));
  return out;
}

/** All the overlap in a week, in minutes: a change may lower this, never raise it. */
export function totalOverlap(all: Booking[]): number {
  let n = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) for (const t of targetsOf(all[i])) n += overlapOn(all[j], all[i], t);
  return n;
}

/**
 * The quick fix for two blocks that overlap: move the later one (never sleep) so it starts when the other ends, or,
 * when that leaves nothing, so it ends when the other starts. Null when neither works.
 */
export function fixFor(c: Clash): { id: string; s: number; e: number } | null {
  const [keep, move] = c.b.id === "sleep" ? [c.b, c.a] : [c.a, c.b];
  if (move.id === "sleep") return null;
  const [ks, ke] = lineOf(keep), [s, e] = lineOf(move);
  // the one that stays may be from the day before, or start the day after
  for (const k of [0, -DAY, DAY]) {
    if (ke + k > s && ke + k < e && ke + k < DAY) return { id: move.id, s: ke + k, e };
    if (ks + k < e && ks + k > s) return { id: move.id, s, e: ks + k };
  }
  return null;
}

/** A night can be this short and this long, in minutes. */
export const MIN_SLEEP = 3 * 60, MAX_SLEEP = 14 * 60;

/**
 * The night that makes room for a time that runs past bedtime (work until 1:00, bed at 23:00). A night HALO only guessed
 * moves as a whole, 23:00 to 7:00 becomes 1:00 to 9:00; else, or when that is in the way of something, only the bedtime
 * moves. Null when bedtime isn't what is in the way, or when hardly any sleep would be left.
 */
export function laterNight(p: Pick<Profile, "sleep" | "wake" | "assumed">, all: Booking[], x: Booking): { sleep: number; wake: number } | null {
  const night = (sleep: number, wake: number): Booking => ({ id: "sleep", title: "", days: [0, 1, 2, 3, 4, 5, 6], s: mod(sleep), e: mod(wake), wraps: true });
  const [s, e] = lineOf(night(p.sleep, p.wake)), others = all.filter((b) => b.id !== "sleep" && b.id !== x.id);
  // it starts while they are up, and ends during the night
  const start = s + mod(x.s - s), late = start + x.e - x.s - (s + DAY);
  if (start < e || late <= 0 || clashesOf(x, others).length) return null;
  const taken = (n: Booking) => others.reduce((sum, b) => sum + targetsOf(b).reduce((m, t) => m + overlapOn(n, b, t), 0), 0);
  const ok = (n: Booking) => overlapOn(n, x, { d: 0 }) === 0 && taken(n) <= taken(night(p.sleep, p.wake));
  const found = [...(p.assumed.includes("sleep") ? [night(s + late, e + late)] : []), ...(e - s - late >= MIN_SLEEP ? [night(s + late, p.wake)] : [])].find(ok);
  return found ? { sleep: found.s, wake: found.e } : null;
}

/** "every day", "Mon–Fri", "Tue Thu" style list of weekdays, Monday first. */
export function dayList(days: number[], names: string[]): string {
  const order = [1, 2, 3, 4, 5, 6, 0], o = order.filter((d) => days.includes(d));
  if (o.length === 7) return "every day";
  const at = o.map((d) => order.indexOf(d));
  if (o.length > 2 && at.every((v, k) => !k || v === at[k - 1] + 1)) return `${names[o[0]]}–${names[o[o.length - 1]]}`;
  return o.map((d) => names[d]).join(" ");
}
