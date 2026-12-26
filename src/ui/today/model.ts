/*
  What the Today screen shows, worked out from the plan. Pure functions, no UI, so they are easy to test.
  The timeline ("rail"): card height follows duration (never below a readable,
  tappable minimum), gaps are labelled breaks, long fixed blocks are one compact row, back-to-back sessions of one
  task are one card, and hour marks sit at their true position inside each stretch.
*/
import { awakeOf, blocksOfDay, isActive } from "../../engine/planner";
import { dayOf, fmtDur, fmtTime, MIN, partOfDay, relSession, samePlanDay, startOfDay } from "../../engine/time";
import type { Mine, PlanInput, Session, Task, TaskType } from "../../engine/types";

export type Part = "Morning" | "Afternoon" | "Evening";

export type Item =
  | { kind: "session"; key: string; start: number; end: number; session: Session; task: Task; done: boolean; live: boolean }
  | { kind: "group"; key: string; start: number; end: number; sessions: Session[]; task: Task; done: boolean; nextId?: string }
  /** a fixed time, by its id; the work hours have none */
  | { kind: "fixed"; key: string; start: number; end: number; title: string; id?: string }
  /** an event from the user's calendar that HALO keeps free (all-day ones sit above the timeline instead) */
  | { kind: "cal"; key: string; start: number; end: number; title: string; event: string }
  /** a reminder the user set: a moment, not a stretch of time */
  | { kind: "mine"; key: string; start: number; end: number; r: Mine }
  /** what is left of the day, after everything on it and before bed */
  | { kind: "free"; key: string; start: number; end: number; minutes: number };

export interface Seg {
  kind: "item" | "gap";
  key: string;
  start: number;
  end: number;
  h: number;              // minimum height in px
  item?: Item;
  label?: string;         // gaps: "15 m break", "1 h free"
  long?: boolean;         // long fixed block or long gap: compact, with a dashed rail
  compact?: boolean;
  hours: { at: number; pct: number }[];
}

export interface DayPart {
  part: Part;
  segs: Seg[];
  /** where the now line goes: inside segment `index` at `pct` (0–1), or before / after everything */
  now: { index: number; pct: number; inside: boolean } | "before" | "after" | null;
}

const PX_PER_MIN = 1.2;
const HOUR = 60 * MIN;

export const typeLabel: Record<TaskType, string> = { focus: "Focus", routine: "Routine", learning: "Learning" };

/** The session to show in the Now card: the one running now, or the next one still to come. */
export function nextUp(sessions: Session[], now: number): Session | undefined {
  return sessions.filter((s) => isActive(s) && s.end > now).sort((a, b) => a.start - b.start)[0];
}

/** "Next · starts in 25 min", "Next · starting now" or "Next · Tomorrow, 9:00"; "Now" while it runs. */
export function nextLabel(s: Session, now: number): string {
  if (s.state === "started" || (s.start <= now && s.end > now)) return "Now";
  const mins = Math.round((s.start - now) / MIN);
  if (samePlanDay(s.start, now) && mins <= 180) return mins <= 0 ? "Next · starting now" : `Next · starts in ${mins < 60 ? `${mins} min` : fmtDur(mins)}`;
  return `Next · ${relSession(s.start, now)}, ${fmtTime(s.start)}`;
}

/** The status line under the title: sessions still to do today and how long they take. */
export function statusLine(sessions: Session[], now: number): { count: number; minutes: number } {
  const left = sessions.filter((s) => samePlanDay(s.start, now) && isActive(s) && s.end > now);
  return { count: left.length, minutes: left.reduce((a, s) => a + (s.end - Math.max(s.start, now)) / MIN, 0) };
}

/** Everything on one day as timeline items, in time order. */
export function dayItems(input: PlanInput, at: number, mine: Mine[] = []): Item[] {
  const day = dayOf(at, input.profile);
  const { now } = input;
  const items: Item[] = [];
  const blocks = blocksOfDay(day, input.profile, input.commitments);
  for (const b of blocks) {
    if (b.allDay) continue;
    if (b.cal) items.push({ kind: "cal", key: `c${b.start}${b.cal}`, start: b.start, end: b.end, title: b.title, event: b.cal });
    else items.push({ kind: "fixed", key: `f${b.start}${b.title}`, start: b.start, end: b.end, title: b.title, id: b.id });
  }

  const tasks = new Map(input.tasks.map((t) => [t.id, t]));
  const ses = input.sessions.filter((s) => dayOf(s.start, input.profile) === day && s.state !== "moved" && tasks.has(s.taskId)).sort((a, b) => a.start - b.start);
  // runs: the same task back to back, with only short breaks and nothing else in between
  const runs: Session[][] = [];
  for (const x of ses) {
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    const clear = prev && !blocks.some((b) => b.start < x.start && b.end > prev.end) && !ses.some((o) => o.taskId !== x.taskId && o.start >= prev.end && o.start < x.start);
    if (prev && prev.taskId === x.taskId && x.start - prev.end <= 30 * MIN && clear) run.push(x); else runs.push([x]);
  }
  for (const run of runs) {
    const task = tasks.get(run[0].taskId)!;
    const doneOf = (s: Session) => s.state === "done" || s.state === "part";
    if (run.length > 1) {
      items.push({ kind: "group", key: `g${run[0].id}`, start: run[0].start, end: run[run.length - 1].end, sessions: run, task, done: run.every(doneOf), nextId: run.find(isActive)?.id });
    } else {
      const s = run[0];
      items.push({ kind: "session", key: s.id, start: s.start, end: s.end, session: s, task, done: doneOf(s), live: s.state === "started" || (isActive(s) && s.start <= now && s.end > now) });
    }
  }
  for (const r of mine) if (dayOf(r.at, input.profile) === day) items.push({ kind: "mine", key: `m${r.id}`, start: r.at, end: r.at, r });
  if (ses.some(isActive)) {
    const ends = Math.max(...items.map((it) => it.end)), from = day === dayOf(now, input.profile) ? Math.max(ends, now) : ends;
    const minutes = Math.floor((awakeOf(day, input.profile)[1] - from) / MIN);
    if (minutes >= 30) items.push({ kind: "free", key: "free", start: from + 1, end: from + 1, minutes });
  }
  return items.sort((a, b) => a.start - b.start);
}

/** The day split into Morning / Afternoon / Evening, each laid out as rail segments. */
export function buildDay(input: PlanInput, day: number, mine: Mine[] = []): DayPart[] {
  const items = dayItems(input, day, mine);
  const today = dayOf(day, input.profile);
  // after midnight is still this day's evening, and what is left of a night shift is its morning
  const partOf = (ms: number): Part => (startOfDay(ms) > today ? "Evening" : ms < today ? "Morning" : partOfDay(ms));
  const parts = new Map<Part, Item[]>();
  for (const it of items) {
    const p = partOf(it.start);
    if (!parts.has(p)) parts.set(p, []);
    parts.get(p)!.push(it);
  }
  const nowPart = today === dayOf(input.now, input.profile) ? partOf(input.now) : null;
  if (nowPart && !parts.has(nowPart)) parts.set(nowPart, []);
  return (["Morning", "Afternoon", "Evening"] as const).filter((p) => parts.has(p))
    .map((part) => layout(part, parts.get(part)!, part === nowPart ? input.now : null));
}

const isBlock = (it: Item) => it.kind === "fixed" || it.kind === "cal" || it.kind === "mine";

function layout(part: Part, list: Item[], now: number | null): DayPart {
  const segs: Seg[] = [];
  // the latest end so far: a meeting inside work hours overlaps it, and the gap after both starts when both are over
  let reach = -Infinity, reachKind: Item["kind"] | null = null;
  list.forEach((it, i) => {
    const prev = list[i - 1];
    if (prev && it.start > reach) {
      const gs = reach, ge = it.start;
      const g = (ge - gs) / MIN;
      if (g >= 5) {
        const long = g > 180;
        const between = reachKind !== "fixed" && reachKind !== "cal" && reachKind !== "mine" && reachKind !== "free" && !isBlock(it) && it.kind !== "free";
        segs.push({ kind: "gap", key: `gap${gs}`, start: gs, end: ge, long, h: long ? 40 : Math.min(72, Math.max(26, g * PX_PER_MIN * 0.5)), label: g < 30 ? undefined : `${fmtDur(g)} ${between && g <= 30 ? "break" : "free"}`, hours: [] });   // a short break needs no label
      } else if (g > 0) segs.push({ kind: "gap", key: `gap${gs}`, start: gs, end: ge, h: 8, hours: [] });
    }
    if (it.end > reach) { reach = it.end; reachKind = it.kind; }
    const dur = (it.end - it.start) / MIN;
    const long = isBlock(it) && dur >= 180;
    const compact = long || it.kind === "group";
    segs.push({ kind: "item", key: it.key, start: it.start, end: it.end, item: it, long, compact, h: it.kind === "group" ? 176 : long ? 52 : Math.max(isBlock(it) ? 52 : 58, dur * PX_PER_MIN), hours: [] });
  });
  for (const g of segs) g.hours = hourMarks(g, now);

  let nowPos: DayPart["now"] = null;
  if (now != null) {
    const idx = segs.findIndex((g) => now >= g.start && now < g.end);
    if (list.length === 0 || now < list[0].start) nowPos = "before";
    else if (idx < 0) nowPos = "after";
    else if (segs[idx].item?.kind !== "group") nowPos = { index: idx, pct: (now - segs[idx].start) / (segs[idx].end - segs[idx].start), inside: segs[idx].kind === "item" };
  }
  return { part, segs, now: nowPos };
}

/** Hour marks inside a stretch, skipping ones that would sit on a start time, the next row or the now line. */
function hourMarks(g: Seg, now: number | null): Seg["hours"] {
  if (g.compact || g.long || g.end - g.start < 30 * MIN) return [];
  const d = new Date(g.start); d.setMinutes(0, 0, 0);
  const out: Seg["hours"] = [];
  for (let h = d.getTime() + HOUR; h < g.end - 8 * MIN; h += HOUR) {
    const pct = (h - g.start) / (g.end - g.start);
    const px = pct * g.h;                         // short cards are stretched, so judge by pixels, not minutes
    if (g.kind === "item" && px < 30) continue;   // would sit on the start time
    if (g.h - px < 12) continue;                  // would sit on the next row
    if (now != null && Math.abs(h - now) < 12 * MIN) continue;
    out.push({ at: h, pct });
  }
  return out;
}
