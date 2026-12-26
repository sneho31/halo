/*
  The Your day dial: a 24-hour ring (midnight at the top, clockwise) holding sleep and the fixed times of one day.
  Pure maths, so it is easy to test: drawing (block shapes, grips, ticks), touch (which handle or block a finger is
  on, which minute it points at) and the rules of a drag (15-minute steps, nothing overlaps).

  Everything is in the ring's own 300 × 300 box; the component scales it to the screen.
*/

import { slotsOf, type Occ, type Owner } from "../../engine/dayClash";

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
/** One block on the ring. Sleep is two times of the day; a fixed time that runs past midnight ends over 1440. */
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

/** The tick ring just inside the blocks, as one path: every 15 minutes, longer on the hour, gaps at midnight and noon for their labels. */
export function ticksPath(): { minor: string; hour: string } {
  let minor = "", hour = "";
  const r0 = R - HW - 4;
  for (let i = 0; i < DAY / STEP; i++) {
    const onHour = i % 4 === 0, [x1, y1] = pointAt(i * STEP, r0), [x2, y2] = pointAt(i * STEP, r0 - (onHour ? 8 : 4));
    const seg = `M ${f1(x1)} ${f1(y1)} L ${f1(x2)} ${f1(y2)} `;
    if (onHour) hour += seg; else minor += seg;
  }
  return { minor, hour };
}

/** Midnight and noon, written inside the ticks (6 and 18 are left out: names sit beside the ring there). */
export const HOUR_LABELS = [0, 720].map((m) => { const [x, y] = pointAt(m, R - HW - 22); return { m, x, y }; });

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

export interface Limits { /** who holds each slot on the block's days and the days after them (the block itself left out) */ occ: Occ; min: number; max: number }

/** Why a block can't be somewhere: something is there (and what), or it would be too short or too long. */
export type Why = { ok: true } | { ok: false; hit: Owner | null };

/** Where booked time is looked up for a block: sleep goes round the ring, a fixed time along its own day and into the next. */
const cover = (it: DialItem, s: number, e: number) => (it.wraps ? slots(s, e) : new Set(slotsOf(s, e)));

/** Could the block be here? Only the slots it newly covers must be free, so data that already overlapped can still shrink. */
export function fits(it: DialItem, s: number, e: number, lim: Limits, was = cover(it, it.s, it.e)): Why {
  const len = it.wraps ? span(s, e) : e - s;
  if (len < lim.min || len > lim.max) return { ok: false, hit: null };
  for (const x of cover(it, s, e)) if (lim.occ[x]?.length && !was.has(x)) return { ok: false, hit: lim.occ[x][0] };
  return { ok: true };
}

/**
 * Move one end of a block toward the minute a finger points at, one step at a time, stopping at the first step that
 * would not fit (another block, too short or too long). `stopped` says it ran into something, and `hit` what that was
 * (null for a length limit). An end that was typed in between two steps goes to the next one.
 */
export function stepTo(it: DialItem, end: End, target: number, lim: Limits): { s: number; e: number; stopped: boolean; hit: Owner | null } {
  let was = cover(it, it.s, it.e), s = it.s, e = it.e;
  const d = towards(end === "s" ? s : e, target);
  const next = (m: number) => (d > 0 ? Math.floor(m / STEP) + 1 : Math.ceil(m / STEP) - 1) * STEP;
  for (let n = 0; n < Math.abs(d) / STEP; n++) {
    let ns = end === "s" ? next(s) : s, ne = end === "e" ? next(e) : e, own = was;
    if (it.wraps) { ns = mod(ns); ne = mod(ne); }
    // a time belongs to the day it starts on: dragged over midnight, its start is late that day now, or early
    else if (ns < 0 || ns >= DAY) { const by = ns < 0 ? DAY : -DAY; ns += by; ne += by; own = new Set(); }
    const why = fits(it, ns, ne, lim, own);
    if (!why.ok) return { s, e, stopped: true, hit: why.hit };
    s = ns; e = ne; was = own;
  }
  return { s, e, stopped: false, hit: null };
}

/** What a drag (or a typed time) ran into, for the line under the dial. `want` is the time that was asked for. */
export type DialNote =
  | { kind: "stop"; hit: Owner; at: number; want?: Wanted }   // it goes no further than this
  | { kind: "jump"; hit: Owner; at: number; want?: Wanted }   // the finger is on something; the block waits in the nearest gap
  | { kind: "fill"; len: number; full: number }              // the gap was shorter than the block, so it fills the gap
  | { kind: "none" };                                         // no free time at all on these days
export interface Wanted { start: number; end: number }

/**
 * Move a whole fixed time so it follows the finger (`want` is where its start would be, `finger` the minute under the
 * finger), keeping its length `full` from when it was grabbed:
 *  - finger on free time: the block goes there, kept inside that free gap; a gap shorter than the block is filled
 *    completely (and the full length comes back in a bigger gap);
 *  - finger on something booked: the block goes to the free gap nearest the finger, so it jumps to the far side only
 *    once the finger is past the middle.
 * It always starts on its own day and may run on into the night after it.
 */
export function moveTo(it: DialItem, want: number, finger: number, occ: Occ, full: number): { s: number; e: number; note: DialNote | null } {
  const n = DAY / STEP;
  const free = (i: number) => i >= 0 && i < 2 * n && !occ[i].length;
  const gapAt = (i: number) => { let a = i, z = i + 1; while (free(a - 1)) a--; while (free(z)) z++; return { a: a * STEP, z: z * STEP }; };
  const starts = (i: number) => free(i) && gapAt(i).a < DAY;   // a gap the block can start in on its own day
  const asked = { start: mod(want), end: mod(want) + full };
  let w = asked.start;
  // the slot under the finger, counted from the 0:00 of the block's day (a little before its start is still on it)
  let at = Math.max(0, Math.floor((w + mod(finger - w + STEP) - STEP) / STEP)), side = 0, hit: Owner | null = null;
  if (free(at) && !starts(at)) { at -= n; w -= DAY; }          // free only on the day after: the same hours of its own day
  if (!free(at)) {
    hit = occ[at][0];
    // the nearest gap on either side of the finger; or at the other end of the day, since the ring goes on over midnight (that far only when it is an hour nearer)
    let best = Infinity, found = -1, by = 0;
    for (const [over, extra] of [[0, 0], [at < n ? n : -n, 4]]) for (let k = 0; k < n && k + extra < best; k++) {
      const s = starts(at + over + k) ? 1 : starts(at + over - k) ? -1 : 0;
      if (s) { best = k + extra; found = at + over + s * k; side = k ? s : 0; by = over; break; }
    }
    if (found < 0) return { s: it.s, e: it.e, note: { kind: "none" } };
    at = found; w += by * STEP;
  }
  const { a, z } = gapAt(at);
  if (z - a < full) return { s: a, e: z, note: { kind: "fill", len: z - a, full } };
  const last = Math.min(z - full, DAY - STEP);
  // what is booked lies behind the finger: start right after it; it lies ahead: end right before it
  const s = side > 0 ? a : side < 0 ? last : Math.max(a, Math.min(last, w));
  if (hit) return { s, e: s + full, note: { kind: "jump", hit, at: s, want: asked } };
  // the finger is on free time, but the block doesn't fit under it: something holds it back on one side
  const wall = s < w && s === z - full ? occ[z / STEP]?.[0] : s > w ? occ[a / STEP - 1]?.[0] : undefined;
  return { s, e: s + full, note: wall ? { kind: "stop", hit: wall, at: s < w ? z : a, want: asked } : null };
}

/* Names sit outside the ring, in a column on each side, joined to their block by a thin leader line. */

/** room on each side of the ring's box for the names, and the visible box around it all (viewBox x, y, w, h). Sized
    for a dial as wide as a phone (about 360 dp), where a unit is about 0.78 dp and a name is about 12 dp. */
export const PAD = 82;
export const VIEW = { x: -PAD, y: 8, w: BOX + PAD * 2, h: BOX - 16 };
export const LABEL = { size: 15, line: 17.5, char: 9.2 };
const COL = R + HW + 12;
/** how many letters fit on a line in a side column */
export const LABEL_ROOM = Math.floor((PAD + C - COL - 6) / LABEL.char);

/**
 * A name on at most two lines, split at spaces (one long word at a hyphen); too long ends in "…". "Gym · Tu Th" puts the days on a line of their
 * own under the name.
 */
export function wrapLabel(text: string, room = LABEL_ROOM): string[] {
  const cut = (x: string) => (x.length > room ? x.slice(0, room - 1).trimEnd() + "…" : x);
  if (text.includes(" · ")) { const [name, rest] = text.split(" · "); return [...wrapLabel(name, room), cut(rest)]; }
  if (text.length > room && !text.includes(" ")) return [text.slice(0, room - 1) + "-", cut(text.slice(room - 1))];
  const out = [""];
  for (const w of text.split(" ")) {
    const cur = out[out.length - 1];
    if (!cur) out[out.length - 1] = w;
    else if ((cur + " " + w).length <= room) out[out.length - 1] = cur + " " + w;
    else out.push(w);
  }
  return (out.length > 2 ? [out[0], out.slice(1).join(" ")] : out).map(cut);
}

export interface PlacedLabel {
  id: string;
  lines: string[];
  right: boolean;
  /** text x (start on the right, end on the left) and the middle of its lines */
  x: number;
  y: number;
  /** the leader: from the ring's edge, out a little, then across to the text */
  leader: string;
}

/**
 * Lay out names beside the ring: each goes on the side its block's middle is on, level with it, then names on the
 * same side are nudged apart so none overlap, and kept inside the box.
 */
export function layoutLabels(list: { id: string; s: number; e: number; text: string }[]): PlacedLabel[] {
  const top = VIEW.y + 2, bottom = VIEW.y + VIEW.h - 2;
  const all = list.map((l) => {
    const mid = l.s + span(l.s, l.e) / 2, a = angleOf(mid);
    const [ex, ey] = pointAt(mid, R + HW + 2), [ax, ay] = pointAt(mid, R + HW + 8);
    const lines = wrapLabel(l.text);
    return { id: l.id, text: l.text, col: COL, lines, right: Math.cos(a) >= -1e-9, ex, ey, ax, ay, y: ay, h: lines.length * LABEL.line + 5 };
  });
  for (const side of [true, false]) {
    const col = all.filter((l) => l.right === side).sort((p, q) => p.y - q.y);
    // down from the top edge, then back up from the bottom one: only names that are in each other's way move
    col.forEach((l, i) => { l.y = Math.max(l.y, i ? col[i - 1].y + (col[i - 1].h + l.h) / 2 : top + l.h / 2); });
    for (let i = col.length - 1; i >= 0; i--) col[i].y = Math.min(col[i].y, i < col.length - 1 ? col[i + 1].y - (col[i].h + col[i + 1].h) / 2 : bottom - col[i].h / 2);
  }
  // the ring curves away from the first and last name of a side, so a name that was cut or broken may reach in there
  const whole = (lines: string[]) => !lines.some((x) => /[…-]$/.test(x));
  for (const side of [true, false]) {
    const col = all.filter((l) => l.right === side).sort((p, q) => p.y - q.y);
    for (const l of new Set([col[0], col[col.length - 1]])) {
      if (!l || whole(l.lines)) continue;
      const near = Math.abs(l.y - C) - l.h / 2, reach = Math.sqrt(Math.max(0, COL * COL - Math.max(0, near) ** 2));
      const lines = wrapLabel(l.text, Math.floor((PAD + C - reach - 6) / LABEL.char));
      if (lines.length <= l.lines.length && whole(lines)) { l.lines = lines; l.col = reach; }
    }
  }
  return all.map((l) => {
    const x = l.right ? C + l.col : C - l.col, tip = x + (l.right ? -4 : 4);
    return { id: l.id, lines: l.lines, right: l.right, x, y: l.y, leader: `M ${f1(l.ex)} ${f1(l.ey)} L ${f1(l.ax)} ${f1(l.ay)} L ${f1(tip)} ${f1(l.y)}` };
  });
}
