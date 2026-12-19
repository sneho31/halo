/* Where every tick of the Pulse goes, and what is said about a session. Pure, so it is easy to test. */
import * as copy from "../copy";
import { fmtDur, fmtRange, HOUR, isClock12, MIN, minutesOfDay } from "../engine/time";
import type { Session } from "../engine/types";

export type Kind = "done" | "now" | "plan" | "gap";
export interface Tick { x: number; h: number; kind: Kind; /** which session, or -1 between them */ i: number }
export interface Layout { ticks: Tick[]; labels: { x: number; at: number }[]; hits: { x: number; w: number }[]; breaks: number[]; nowX: number | null; /** px between ticks */ gap: number }

const PAD = 10 * MIN;       // a little room before the first and after the last session
const FAR = 3 * HOUR;       // a longer gap (work, usually) is cut out
const CUT = 22;             // px for a cut
const MIN_GAP = 3.7;        // px between ticks
const MIN_HIT = 40;
export const WORK = 22;    // px: every working tick is this tall
/** On the half pixel, so thin lines stay sharp instead of smearing over two pixels. */
const snap = (x: number) => Math.round(x * 2) / 2;

const isDone = (s: Session) => s.state === "done" || s.state === "part";
export const isRunning = (s: Session, now: number) => s.state === "started" || (s.state === "planned" && s.start <= now && s.end > now);

/** The session to read out first: the one running, else the next one, else the last. */
export function focusOf(list: Session[], now: number): number {
  const run = list.findIndex((s) => isRunning(s, now));
  if (run >= 0) return run;
  const next = list.findIndex((s) => s.state === "planned" && s.start > now);
  return next >= 0 ? next : list.length - 1;
}

export function layout(list: Session[], now: number, W: number, labelW: number): Layout {
  const wins: { s: number; e: number }[] = [];
  for (const x of list) {
    const w = wins[wins.length - 1];
    if (w && x.start - w.e <= FAR) w.e = Math.max(w.e, x.end + PAD);
    else wins.push({ s: x.start - PAD, e: x.end + PAD });
  }
  const span = wins.reduce((n, w) => n + w.e - w.s, 0);
  const px = Math.max(0, W - 6 - CUT * (wins.length - 1)) / span;
  const step = [5, 10, 15].find((m) => m * MIN * px >= MIN_GAP) ?? 15;

  const out: Layout = { ticks: [], labels: [], hits: [], breaks: [], nowX: null, gap: step * MIN * px };
  const X = (ms: number, k: number, left: number) => left + (ms - wins[k].s) * px;
  let left = 3, lastLabel = -Infinity;
  const lefts = wins.map((w, k) => {
    const at = left;
    left += (w.e - w.s) * px + CUT;
    if (k > 0) out.breaks.push(at - CUT / 2);
    return at;
  });
  wins.forEach((w, k) => {
    for (let t = Math.ceil(w.s / (step * MIN)) * step * MIN; t <= w.e; t += step * MIN) {
      const i = list.findIndex((s) => t >= s.start && t < s.end);
      const s = list[i];
      // one height for work, a dot for a break: the breaks alone tell sessions apart
      out.ticks.push({ x: snap(X(t, k, lefts[k])), h: s ? WORK : 0, i, kind: !s ? "gap" : isDone(s) ? "done" : isRunning(s, now) && t <= now ? "now" : "plan" });
    }
    for (let t = Math.ceil(w.s / HOUR) * HOUR; t <= w.e; t += HOUR) {
      const x = X(t, k, lefts[k]);
      if (x - labelW / 2 < -2 || x + labelW / 2 > W + 2 || x - lastLabel < labelW + 6) continue;
      out.labels.push({ x: snap(x), at: t });
      lastLabel = x;
    }
    if (now >= w.s && now <= w.e) out.nowX = snap(X(now, k, lefts[k]));
  });
  // a short session is still easy to tap, without reaching past the middle of the gap to its neighbours
  const edge = list.map((s) => { const k = wins.findIndex((w) => s.start >= w.s && s.end <= w.e); return [X(s.start, k, lefts[k]), X(s.end, k, lefts[k])]; });
  out.hits = edge.map(([a, b], i) => {
    const grow = Math.max(0, (MIN_HIT - (b - a)) / 2);
    const lo = Math.max(a - grow, i ? (edge[i - 1][1] + a) / 2 : 0), hi = Math.min(b + grow, i < edge.length - 1 ? (b + edge[i + 1][0]) / 2 : W);
    return { x: lo, w: hi - lo };
  });
  return out;
}

/** "7:30 – 8:15 PM": AM or PM is said once when both ends share it. */
export function shortRange(a: number, b: number): string {
  const r = fmtRange(a, b);
  return isClock12() && minutesOfDay(a) < 720 === minutesOfDay(b) < 720 ? r.replace(/ [AP]M/, "") : r;
}

export function status(s: Session, now: number): { text: string; tone: "done" | "now" | "plan" } {
  if (s.state === "done") return { text: copy.strip.done, tone: "done" };
  if (s.state === "part") return { text: copy.strip.part, tone: "done" };
  if (isRunning(s, now)) return { text: s.end > now ? copy.strip.left(fmtDur(Math.ceil((s.end - now) / MIN))) : copy.strip.running, tone: "now" };
  if (s.end <= now) return { text: copy.strip.unmarked, tone: "plan" };
  const mins = Math.ceil((s.start - now) / MIN);
  return { text: mins <= 180 ? copy.strip.in(fmtDur(mins)) : copy.strip.planned, tone: "plan" };
}
