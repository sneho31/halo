import type { Commitment, Profile } from "./types";

/*
  What is already booked in a week: sleep, work and fixed times, in 15-minute slots, with who owns each slot and on
  which days. Your day uses it to stop a block at its neighbours on every day it runs (not only the day on screen),
  and the store uses it so nothing is ever saved on top of something else.

  Work does not count on rest days. A one-off fixed time counts on its own date; a weekly time on any of its weekdays.
*/

const DAY = 1440, STEP = 15, N = DAY / STEP;

export interface Booking {
  id: string;
  title: string;
  /** the weekdays it runs on (0 = Sunday) */
  days: number[];
  /** a one-off on this date (yyyy-mm-dd); `days` then holds that date's weekday */
  date?: string;
  s: number;
  e: number;
  /** runs past midnight (only sleep) */
  wraps: boolean;
}

/** A day something could land on. With a date, one-offs count only on that date; without one, on any date. */
export interface Target { d: number; key?: string }

export interface Owner { id: string; title: string; days: number[]; date?: string }
/** 96 slots, each listing what is booked there on the days asked about */
export type Occ = Owner[][];

const weekdayOf = (key: string) => new Date(key + "T12:00").getDay();
const mod = (m: number) => ((m % DAY) + DAY) % DAY;

/** Every slot a time touches, rounding outward (so 9:10–9:50 holds 9:00–10:00). */
export function slotsOf(s: number, e: number, wraps: boolean): number[] {
  const len = wraps ? mod(e - s) || DAY : Math.max(0, e - s);
  if (len === 0) return [];
  const a = Math.floor(s / STEP), z = Math.ceil((s + len) / STEP);
  const out: number[] = [];
  for (let i = a; i < z && out.length < N; i++) out.push(((i % N) + N) % N);
  return out;
}

/** The days work really happens: rest days never count. */
export const workDaysOf = (p: Pick<Profile, "workDays" | "restDays">) => p.workDays.filter((d) => !p.restDays.includes(d));

/** Everything booked, as one list: sleep, work, then fixed times. */
export function bookings(p: Pick<Profile, "sleep" | "wake" | "workDays" | "workStart" | "workEnd" | "restDays">, cms: Commitment[], names = { sleep: "Sleep", work: "Work" }): Booking[] {
  const out: Booking[] = [{ id: "sleep", title: names.sleep, days: [0, 1, 2, 3, 4, 5, 6], s: p.sleep % DAY, e: p.wake, wraps: true }];
  const wd = workDaysOf(p);
  if (wd.length && p.workEnd > p.workStart) out.push({ id: "work", title: names.work, days: wd, s: p.workStart, e: p.workEnd, wraps: false });
  for (const c of cms) out.push({ id: c.id, title: c.title, days: c.date ? [weekdayOf(c.date)] : c.days, date: c.date, s: c.start, e: c.end, wraps: false });
  return out;
}

/** The targets of a booking: its weekdays, or its one date. */
export const targetsOf = (b: Pick<Booking, "days" | "date">): Target[] => (b.date ? [{ d: weekdayOf(b.date), key: b.date }] : b.days.map((d) => ({ d })));

/** Does a booking happen on this target? */
export function on(b: Booking, t: Target): boolean {
  if (!b.days.includes(t.d)) return false;
  return !b.date || !t.key || b.date === t.key;
}

/** The weekdays of `targets` that a booking happens on. */
export const daysOn = (b: Booking, targets: Target[]) => [...new Set(targets.filter((t) => on(b, t)).map((t) => t.d))];

/** Who holds each slot on any of these days, leaving out `except`. */
export function occupancy(all: Booking[], targets: Target[], except?: string | null): Occ {
  const o: Occ = Array.from({ length: N }, () => []);
  for (const b of all) {
    if (b.id === except) continue;
    const days = daysOn(b, targets);
    if (!days.length) continue;
    const owner: Owner = { id: b.id, title: b.title, days, date: b.date };
    for (const i of slotsOf(b.s, b.e, b.wraps)) o[i].push(owner);
  }
  return o;
}

/** Minutes two times share (either may wrap past midnight). */
export function overlapMinutes(a: Pick<Booking, "s" | "e" | "wraps">, b: Pick<Booking, "s" | "e" | "wraps">): number {
  const parts = (x: Pick<Booking, "s" | "e" | "wraps">): [number, number][] => {
    const s = mod(x.s), e = x.wraps ? mod(x.e) : x.e;
    if (!x.wraps || e > s) return [[s, x.wraps ? e : x.e]];
    return [[s, DAY], [0, e]];
  };
  let n = 0;
  for (const [s1, e1] of parts(a)) for (const [s2, e2] of parts(b)) n += Math.max(0, Math.min(e1, e2) - Math.max(s1, s2));
  return n;
}

/** Do two bookings ever happen on the same day? */
export function shareADay(a: Booking, b: Booking): boolean {
  return targetsOf(a).some((t) => on(b, t)) || targetsOf(b).some((t) => on(a, t));
}

export interface Clash { a: Booking; b: Booking; minutes: number; days: number[] }

/** What a booking would sit on top of, and on which days. */
export function clashesOf(x: Booking, all: Booking[]): Clash[] {
  const out: Clash[] = [];
  for (const b of all) {
    if (b.id === x.id || !shareADay(x, b)) continue;
    const m = overlapMinutes(x, b);
    if (m > 0) out.push({ a: b, b: x, minutes: m, days: daysOn(b, targetsOf(x)).length ? daysOn(b, targetsOf(x)) : daysOn(x, targetsOf(b)) });
  }
  return out;
}

/** Overlapping pairs on one day, the earlier-starting first in each pair. */
export function clashesOn(all: Booking[], t: Target): Clash[] {
  const here = all.filter((b) => on(b, t)).sort((a, b) => (a.wraps ? -1 : b.wraps ? 1 : a.s - b.s));
  const out: Clash[] = [];
  for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++) {
    const m = overlapMinutes(here[i], here[j]);
    if (m > 0) out.push({ a: here[i], b: here[j], minutes: m, days: [t.d] });
  }
  return out;
}

/** All the overlap in a week, in minutes: a change may lower this, never raise it. */
export function totalOverlap(all: Booking[]): number {
  let n = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (shareADay(all[i], all[j])) n += overlapMinutes(all[i], all[j]);
  return n;
}

/**
 * The quick fix for two blocks that overlap: move the later one (never sleep) so it starts when the other ends, or,
 * when that leaves nothing, so it ends when the other starts. Null when neither works.
 */
export function fixFor(c: Clash): { id: string; s: number; e: number } | null {
  const [keep, move] = c.b.id === "sleep" ? [c.b, c.a] : [c.a, c.b];
  if (move.id === "sleep") return null;
  const keepEnd = keep.wraps ? mod(keep.e) : keep.e, keepStart = mod(keep.s);
  if (keepEnd > move.s && keepEnd < move.e) return { id: move.id, s: keepEnd, e: move.e };
  if (keepStart < move.e && keepStart > move.s) return { id: move.id, s: move.s, e: keepStart };
  return null;
}

/** "every day", "Mon–Fri", "Tue Thu" style list of weekdays, Monday first. */
export function dayList(days: number[], names: string[]): string {
  const order = [1, 2, 3, 4, 5, 6, 0], o = order.filter((d) => days.includes(d));
  if (o.length === 7) return "every day";
  const at = o.map((d) => order.indexOf(d));
  if (o.length > 2 && at.every((v, k) => !k || v === at[k - 1] + 1)) return `${names[o[0]]}–${names[o[o.length - 1]]}`;
  return o.map((d) => names[d]).join(" ");
}
