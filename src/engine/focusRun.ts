/*
  A running focus timer (task 4.2). The state is a few timestamps, not a ticking counter, so the timer stays right
  when the app is closed, the phone sleeps, or the demo clock jumps. Everything else is worked out from them.
*/
import { rounds, type FocusCfg, type Seg } from "./focus";

export interface FocusRun {
  sessionId: string;
  segs: Seg[];
  /** when the timer started (app clock) */
  startedAt: number;
  /** set while paused */
  pausedAt: number | null;
  /** real time spent paused, before the current pause */
  pausedMs: number;
  /** timer time jumped over by Skip */
  skippedMs: number;
  /** the part of skippedMs that was focus time: it doesn't count as focused */
  skippedFocusMs: number;
  /** 1 normally; demo tools can run the timer faster */
  speed: number;
}

export interface FocusNow {
  /** index of the current part (focus, break, long break) */
  seg: number;
  /** seconds left in it */
  left: number;
  /** seconds actually focused so far */
  focused: number;
  /** focus rounds: which one, of how many */
  round: number;
  rounds: number;
  /** 0..1 through the current part */
  progress: number;
  finished: boolean;
  paused: boolean;
}

const segMs = (g: Seg) => g.min * 60_000;
export const totalMs = (segs: Seg[]) => segs.reduce((a, g) => a + segMs(g), 0);

export function startRun(sessionId: string, minutes: number, cfg: FocusCfg, now: number, speed = 1): FocusRun {
  return { sessionId, segs: rounds(minutes, cfg), startedAt: now, pausedAt: null, pausedMs: 0, skippedMs: 0, skippedFocusMs: 0, speed };
}

/** Timer time gone by: real time running (sped up for demos) plus whatever Skip jumped over. */
export function elapsedMs(r: FocusRun, now: number): number {
  const wall = (r.pausedAt ?? now) - r.startedAt - r.pausedMs;
  return Math.max(0, wall) * r.speed + r.skippedMs;
}

export function runState(r: FocusRun, now: number): FocusNow {
  const el = elapsedMs(r, now);
  const n = r.segs.filter((g) => g.kind === "focus").length;
  let acc = 0, focusMs = 0, round = 0;
  for (let i = 0; i < r.segs.length; i++) {
    const g = r.segs[i], len = segMs(g);
    if (g.kind === "focus") round++;
    if (el < acc + len) {
      if (g.kind === "focus") focusMs += el - acc;
      const left = (acc + len - el) / 1000;
      return { seg: i, left, focused: Math.max(0, focusMs - r.skippedFocusMs) / 1000, round, rounds: n, progress: (el - acc) / len, finished: false, paused: r.pausedAt != null };
    }
    if (g.kind === "focus") focusMs += len;
    acc += len;
  }
  return { seg: r.segs.length - 1, left: 0, focused: Math.max(0, focusMs - r.skippedFocusMs) / 1000, round: n, rounds: n, progress: 1, finished: true, paused: r.pausedAt != null };
}

export const pauseRun = (r: FocusRun, now: number): FocusRun => (r.pausedAt != null ? r : { ...r, pausedAt: now });
export const resumeRun = (r: FocusRun, now: number): FocusRun => (r.pausedAt == null ? r : { ...r, pausedAt: null, pausedMs: r.pausedMs + (now - r.pausedAt) });

/** Jump to the start of the next part. Skipped focus time is not counted as focused. */
export function skipRun(r: FocusRun, now: number): FocusRun {
  const st = runState(r, now);
  if (st.finished) return r;
  const jump = st.left * 1000;
  return { ...r, skippedMs: r.skippedMs + jump, skippedFocusMs: r.skippedFocusMs + (r.segs[st.seg].kind === "focus" ? jump : 0) };
}

/** New focus settings while running: what is done stays, the rest of the session is split again from here. */
export function reshapeRun(r: FocusRun, cfg: FocusCfg, now: number): FocusRun {
  const st = runState(r, now);
  if (st.finished) return r;
  const doneMin = elapsedMs(r, now) / 60_000;
  const leftMin = totalMs(r.segs) / 60_000 - doneMin;
  const cur = r.segs[st.seg];
  const partMin = cur.min - st.left / 60;
  const past = [...r.segs.slice(0, st.seg), ...(partMin > 0.01 ? [{ kind: cur.kind, min: partMin }] : [])];
  return { ...r, segs: [...past, ...rounds(Math.round(leftMin * 100) / 100, cfg)] };
}

export interface Boundary { at: number; kind: Seg["kind"] | "end"; min: number; round: number }
/** When each coming part begins, on the app clock (for notifications while the app is closed). None while paused. */
export function boundaries(r: FocusRun, now: number): Boundary[] {
  if (r.pausedAt != null) return [];
  const el = elapsedMs(r, now);
  const out: Boundary[] = [];
  let acc = 0, round = 0;
  for (let i = 0; i < r.segs.length; i++) {
    const g = r.segs[i];
    if (g.kind === "focus") round++;
    if (acc > el) out.push({ at: now + (acc - el) / r.speed, kind: g.kind, min: g.min, round });
    acc += segMs(g);
  }
  if (acc > el) out.push({ at: now + (acc - el) / r.speed, kind: "end", min: 0, round });
  return out;
}
