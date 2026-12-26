/* The clock face and the month grid of the pickers, worked out without drawing anything. */
import { addDays, atMinutes, mondayOf } from "../../engine/time";

export type Hand = "hour" | "minute";
/** Where the inner ring (13 to 00, on a 24-hour clock) ends, and where each ring's numbers stand, as parts of the radius. */
const INNER_EDGE = 0.7;
export const RING = { outer: 0.83, inner: 0.55 };

/** The number a finger at x, y points to: an hour of the day, or a minute. `tap`: minutes in fives, as printed; dragged, each one. */
export function pointed(hand: Hand, x: number, y: number, size: number, now: { value: number; h12: boolean; tap?: boolean }): number {
  const r = size / 2, turn = ((Math.atan2(x - r, r - y) * 180) / Math.PI + 360) % 360;
  if (hand === "minute") return now.tap ? (Math.round(turn / 30) * 5) % 60 : Math.round(turn / 6) % 60;
  const n = Math.round(turn / 30) % 12;   // 0 is at the top
  if (now.h12) return n + (now.value >= 720 ? 12 : 0);
  return Math.hypot(x - r, y - r) < r * INNER_EDGE ? (n === 0 ? 0 : n + 12) : n === 0 ? 12 : n;
}

/** Where a number stands: its angle in degrees from the top, and how far out. */
export function placeOf(hand: Hand, n: number, h12: boolean): { turn: number; out: number } {
  if (hand === "minute") return { turn: n * 6, out: RING.outer };
  return { turn: (n % 12) * 30, out: !h12 && (n === 0 || n > 12) ? RING.inner : RING.outer };
}
export const xy = (turn: number, out: number, size: number) => ({ x: (size / 2) * (1 + out * Math.sin((turn * Math.PI) / 180)), y: (size / 2) * (1 - out * Math.cos((turn * Math.PI) / 180)) });

/** A month as whole weeks from Monday; days of the months around it are null. */
export function monthGrid(at: number): (number | null)[][] {
  const d = new Date(at), first = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), month = d.getMonth();
  const weeks: (number | null)[][] = [];
  for (let w = mondayOf(first); w <= atMinutes(new Date(d.getFullYear(), month + 1, 0).getTime(), 0); w = addDays(w, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => { const x = addDays(w, i); return new Date(x).getMonth() === month ? x : null; }));
  }
  return weeks;
}
export const monthOf = (at: number, by = 0) => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth() + by, 1).getTime(); };
