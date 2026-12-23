import { daysOn, freeOn, overlapOn, type Booking, type Target } from "../engine/dayClash";
import type { DialNote } from "./dial/geometry";
import { endAt, placeEnd, placeStart, startAt, type How, type Span } from "./timeText";

/**
 * A new start or end, typed or from a ruler, among everything booked on its days: where it ends up, and what was in the
 * way. Only free time counts, to the minute, so it can start right when a class ends. With `keepEnd` a new start makes
 * it longer or shorter; else it moves the whole time.
 */
export function placeTime(t: Span, which: "start" | "end", v: number, others: Booking[], targets: Target[], { how = "dragged", keepEnd = false }: { how?: How; keepEnd?: boolean } = {}): { t: Span; note: DialNote | null } {
  const free = freeOn(others, targets), first = which === "start";
  const asked = first ? startAt(t, v, !keepEnd) : endAt(t, v, how);
  const to = first ? placeStart(t, v, free, keepEnd) : placeEnd(t, v, free, how);
  if (!to) return { t, note: { kind: "none" } };
  if (to.start === asked.start && to.end === asked.end) return { t: to, note: null };

  /** What is booked somewhere in these minutes, with the days it is there. */
  const over = (s: number, e: number) => {
    const b = [...others].sort((x, y) => x.s - y.s).find((x) => targets.some((d) => overlapOn(x, { s, e, wraps: false }, d) > 0));
    return b && { id: b.id, title: b.title, days: daysOn(b, targets, { s, e }) };
  };
  const [kind, hit, at] = to.start === (first ? asked : t).start ? ["stop", over(to.end, to.end + 1), to.end] as const
    : keepEnd && first && to.end === asked.end ? ["stop", over(to.start - 1, to.start), to.start] as const
    : ["jump", over(asked.start, asked.start + 1) ?? over(asked.start, asked.end), to.start] as const;
  return { t: to, note: hit ? { kind, hit, at, want: asked } : null };
}
