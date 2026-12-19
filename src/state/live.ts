/*
  The focus pill (Live Update): what HALO hands to the phone when you leave the app during focus, and the
  buttons on it. The phone draws the pill and its card by itself (modules/halo-live) and works out every later
  moment from this one picture of the timer, so it stays right while HALO is closed:

  - the water in HALO's outline is the focus built up so far; it rises only while you focus,
  - the eyes say what's happening (open, resting on a break, happy at the end),
  - the halo fills in when the session is complete,
  - the text is the time left in this part, or Paused / Done.

  Pure, so it is easy to test. The buttons open HALO with a link (halo://focus?act=...); see liveRedirect.
*/
import * as copy from "../copy";
import { clock } from "../engine/focus";
import { elapsedMs, runState, type FocusRun } from "../engine/focusRun";
import { fmtDur, fmtTime } from "../engine/time";
import { glyphFor, type MascotGlyph } from "../mascot/glyph";

export interface LivePart { focus: boolean; long: boolean; ms: number }

export interface LivePayload {
  v: 1;
  title: string;
  /** the phone's real time when this was made, and the timer at that moment (timer ms) */
  at: number;
  elapsed: number;
  /** focus counted so far, and by the end of the session if it runs on (ms) */
  focused: number;
  focusTotal: number;
  speed: number;
  paused: boolean;
  parts: LivePart[];
  /** the line under the title during each part, while paused, and at the end */
  lines: string[];
  pausedLine: string;
  doneLine: string;
  labels: { channel: string; pause: string; resume: string; skip: string; finish: string; more: string; paused: string; done: string };
  glyph: MascotGlyph;
  /** where a tap on the card goes */
  url: string;
}

const PART_MS = (min: number) => min * 60_000;

/**
 * The picture of a running focus timer for the phone. `appNow` is the app clock (it can be moved in demos); `realNow`
 * the phone's. `character` picks the mascot drawn in the pill (the cat unless the user chose the hooded figure).
 */
export function livePayload(run: FocusRun, title: string, voice: string, appNow: number, realNow: number, character = "halo"): LivePayload {
  const st = runState(run, appNow);
  const el = elapsedMs(run, appNow);
  const parts: LivePart[] = run.segs.map((g) => ({ focus: g.kind === "focus", long: g.kind === "long", ms: PART_MS(g.min) }));
  // when each part ends, on the app clock, if the timer runs on from now
  const ends: number[] = [];
  let acc = 0;
  for (const p of parts) { acc += p.ms; ends.push(appNow + (acc - el) / run.speed); }
  const rounds = parts.filter((p) => p.focus).length;
  let round = 0;
  const lines = parts.map((p, i) => {
    if (p.focus) round++;
    const next = parts[i + 1];
    if (!p.focus) return copy.live.onBreak(fmtTime(ends[i]), p.long);
    const what = !next ? copy.live.endsAt(fmtTime(ends[i])) : next.focus ? copy.live.roundAt(round + 1, fmtTime(ends[i])) : copy.live.breakAt(fmtTime(ends[i]));
    return copy.live.focusing(round, rounds, what);
  });
  // focus still ahead: the rest of this part if it is focus, and every focus part after it
  let ahead = 0;
  acc = 0;
  for (const p of parts) { if (p.focus) ahead += Math.max(0, Math.min(p.ms, acc + p.ms - el)); acc += p.ms; }
  const focused = Math.round(st.focused * 1000);
  const focusTotal = focused + Math.round(ahead);
  const onBreak = !st.finished && !parts[st.seg].focus;
  return {
    v: 1,
    title,
    at: realNow,
    elapsed: Math.round(el),
    focused,
    focusTotal,
    speed: run.speed,
    paused: st.paused,
    parts,
    lines,
    pausedLine: onBreak ? copy.live.pausedBreak(clock(st.left)) : copy.live.pausedRound(clock(st.left)),
    doneLine: copy.live.done(fmtDur(Math.max(1, Math.round(focusTotal / 60_000)))),
    labels: { channel: copy.live.channel, pause: copy.live.pause, resume: copy.live.resume, skip: copy.live.skip, finish: copy.live.finish, more: copy.live.more, paused: copy.live.chipPaused, done: copy.live.chipDone },
    glyph: glyphFor(voice, character),
    url: "halo://focus",
  };
}

/* ---- The pill's buttons ---- */

export type LiveAct = "pause" | "resume" | "skip" | "more" | "finish";
const ACTS: LiveAct[] = ["pause", "resume", "skip", "more", "finish"];

let pending: LiveAct | null = null;
let listener: (() => void) | null = null;

/**
 * A link from the pill (halo://focus?act=pause) becomes the plain focus screen; the action waits until the plan
 * is loaded and is then done by whoever listens (the app's root). Finish opens the focus screen's finish sheet.
 * Any other link passes through unchanged.
 */
export function liveRedirect(path: string): string {
  const m = /(?:^|\/)focus\?(?:.*&)?act=([a-z]+)/.exec(path);
  const act = m && (ACTS as string[]).includes(m[1]) ? (m[1] as LiveAct) : null;
  if (!act) return path;
  if (act === "finish") return "/focus?panel=end";
  pending = act;
  listener?.();
  return "/focus";
}

/** The action from the pill that hasn't been done yet (once). */
export function takeLiveAct(): LiveAct | null {
  const a = pending;
  pending = null;
  return a;
}

/** Called when an action arrives while the app is already running. */
export function onLiveAct(cb: (() => void) | null): void {
  listener = cb;
}
