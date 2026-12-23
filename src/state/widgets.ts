/*
  The home-screen widgets' picture of the day (modules/halo-live: Now, Now and next, and Quick add).

  The app hands the phone the sessions and fixed times still to come today and tomorrow, the theme's colours and the
  words, whenever any of them change. The widget works out "now" and "next" from the phone's clock by itself, so it
  stays right while HALO is closed, across midnight too (tomorrow's items are already there).

  Pure, so it is easy to test. Times go to the phone on its real clock: a demo can move the app's clock, so every time
  is shifted by the gap between the two.
*/
import * as copy from "../copy";
import { busyIntervalsFor } from "../engine/planner";
import { addDays, fmtDayDate, fmtDur, fmtTime, startOfDay, WD_LONG, weekday } from "../engine/time";
import type { Commitment, Session, Task } from "../engine/types";
import { BOX_SMALL, frameOf, stillPose, type Pal } from "../mascot/art";
import { mix } from "../ui/color";
import type { Mode, Palette } from "../ui/theme";
import { taskStatus } from "../ui/TaskCard";

export interface WidgetItem {
  id: string;
  /** the task it belongs to ("" for a fixed time) */
  task: string;
  title: string;
  /** on the phone's real clock (ms) */
  start: number;
  end: number;
  /** as HALO shows them: "17:30", "5:30 PM" */
  from: string;
  to: string;
  dot: string;
  dur: string;
  /** the task's deadline ("Sat 26 Dec"), or "" when it has none */
  due: string;
  /** a fixed time (work, gym): no Start focus or Done on it */
  fixed: boolean;
}

interface HaloPart { d: string; c: string; night?: string }

export interface WidgetSnapshot {
  v: 1;
  dark: boolean;
  /** today on the phone's clock (yyyymmdd), and today's sessions done, of all of them */
  key: number;
  done: number;
  total: number;
  /** the weekday name for the header, and the "1 task at risk" chip (empty when everything fits) */
  day: string;
  look: string;
  s: WidgetItem[];
  c: Record<string, string>;
  /** the colours for the phone's dark mode, when HALO follows the phone; the widget then switches by itself */
  night?: Record<string, string>;
  /** HALO, for Quick add and for a day without a task: his drawing box, and his shapes from back to front in two moods */
  halo: { box: number[]; hello: HaloPart[]; happy: HaloPart[] };
  l: Record<string, string>;
}

export interface WidgetInput {
  /** the app's clock, and the phone's */
  now: number;
  realNow: number;
  tasks: Task[];
  sessions: Session[];
  commitments: Commitment[];
  c: Palette;
  mode: Mode;
  /** HALO's own colours in this mode */
  pal: Pal;
  /** when HALO follows the phone's setting: the dark colours to go with the light ones above */
  night?: { c: Palette; pal: Pal };
}

const keyOf = (ms: number) => { const d = new Date(ms); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const LIVE = new Set(["planned", "started"]);
/** With a plain space: where the widget is too narrow for "5:30 PM", PM goes under the time, never a lone M. */
const clock = (ms: number) => fmtTime(ms).replace("\u00a0", " ");

export function widgetSnapshot({ now, realNow, tasks, sessions, commitments, c, mode, pal, night }: WidgetInput): WidgetSnapshot {
  const shift = realNow - now;
  const from = startOfDay(now), until = addDays(from, 2);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const typeDot = (t: Task) => (t.type === "focus" ? c.typeFocus : t.type === "routine" ? c.typeRoutine : c.typeLearning);

  const items: WidgetItem[] = [];
  for (const x of sessions) {
    const t = byId.get(x.taskId);
    if (!t || t.done || !LIVE.has(x.state) || x.end <= now || x.start >= until) continue;
    items.push({ id: x.id, task: t.id, title: t.title, start: x.start + shift, end: x.end + shift, from: clock(x.start), to: clock(x.end),
      dot: typeDot(t), dur: fmtDur((x.end - x.start) / 60_000), due: t.open ? "" : fmtDayDate(t.deadline), fixed: false });
  }
  for (const cm of commitments) {
    for (const [a, b] of busyIntervalsFor(cm, from, 2)) {
      if (b <= now) continue;
      items.push({ id: `fixed:${cm.id}:${a}`, task: "", title: cm.title, start: a + shift, end: b + shift, from: clock(a), to: clock(b),
        dot: c.typeFixed, dur: fmtDur((b - a) / 60_000), due: "", fixed: true });
    }
  }
  items.sort((a, b) => a.start - b.start);

  // today's sessions (not fixed times), for "Day's done · 4 of 4 finished"
  const todays = sessions.filter((x) => x.state !== "moved" && x.start >= from && x.start < addDays(from, 1) && byId.has(x.taskId));
  const done = todays.filter((x) => x.state === "done" || x.state === "part" || byId.get(x.taskId)?.done).length;
  const risky = tasks.filter((t) => taskStatus(t, sessions) === "risk").length;

  return {
    v: 1,
    dark: mode !== "light",
    key: keyOf(realNow),
    done,
    total: todays.length,
    day: WD_LONG[weekday(now)],
    look: risky ? copy.widgets.atRisk(risky) : "",
    s: items,
    c: widgetColours(c, mode),
    ...(night && { night: widgetColours(night.c, "dark") }),
    halo: haloArt(pal, night?.pal),
    l: widgetLabels(),
  };
}

/**
  The widgets are built from three layers, each standing on the one below: the base on the wallpaper, blocks on the
  base, and buttons on the blocks. Every block has a face and a darker lower edge (flat colours, no glow or blur).
  Light: white blocks on the pale page colour. Dark: each layer is lighter than the one under it. Pitch black: greys on
  true black. The base has no outline: the home screen rounds the corners more than it tells apps and cuts one to pieces.
*/
export function widgetColours(c: Palette, mode: Mode): Record<string, string> {
  const light = mode === "light", black = mode === "black";
  const down = (x: string, by: number) => mix(x, "#000000", by);
  const up = (by: number) => mix(c.surface, c.ink, by);
  const card = light ? c.surface : up(black ? 0.09 : 0.07);
  const hero = light ? c.heroA : black ? up(0.16) : mix(c.heroB, c.primary, 0.14);
  const key = light ? c.primarySoft : up(black ? 0.2 : 0.17);
  const quiet = mix(hero, c.onHero, 0.16);
  const base = light || black ? c.bg : c.surface;
  return {
    base,
    card, cardEdge: light ? mix(c.line, c.lineStrong, 0.22) : down(card, 0.45),
    hero, heroEdge: down(hero, 0.4), onHero: c.onHero, onHero2: black ? c.ink2 : c.onHero2,
    track: mix(hero, c.onHero, 0.2), now: c.accent, nowPale: c.accentPale,
    go: c.accent, goEdge: mix(c.accent, "#7A2E08", light ? 0.42 : 0.5), onGo: c.onAccent,
    quiet, quietEdge: down(hero, 0.45),
    ink: c.ink, ink2: c.ink2, ink3: c.ink3, line: light ? c.line : mix(card, c.ink, 0.11),
    main: c.primary, mainEdge: down(c.primary, light ? 0.34 : 0.42), onMain: c.onPrimary,
    key, keyEdge: light ? mix(c.primarySoft, c.primary, 0.32) : down(key, 0.45), onKey: light ? c.onPrimarySoft : c.ink,
    warnBg: c.accentSoft, warnFg: c.onAccentSoft,
    // the names older builds read; they can go once no phone has one: the outline (the first build of 23 December) ...
    rim: base,
    // ... and these, from before that
    surface: c.surface, primary: c.primary, onPrimary: c.onPrimary, soft: c.primarySoft, onSoft: c.onPrimarySoft,
    btnLine: mix(c.line, c.lineStrong, 0.35), accent: c.accent, accentPale: c.accentPale,
  };
}

/** HALO standing still, saying hello or happy that the day is done: the app's own drawing, handed over as shapes. */
function haloArt(pal: Pal, night?: Pal): WidgetSnapshot["halo"] {
  const layers: [string, keyof Pal][] = [["body", "body"], ["shade", "low"], ["shadow", "low"], ["eyes", "eye"], ["ringLow", "nowLow"], ["ringTop", "now"]];
  const draw = (mood: "hello" | "happy"): HaloPart[] => {
    const f = frameOf(mood, stillPose(mood), 0, false);
    return layers.map(([k, ink]) => ({ d: f[k] as string, c: pal[ink], ...(night && { night: night[ink] }) }));
  };
  return { box: [...BOX_SMALL], hello: draw("hello"), happy: draw("happy") };
}

/** The words the widget needs, without the functions (those are for the sheet). */
export function widgetLabels(): Record<string, string> {
  const words = Object.fromEntries(Object.entries(copy.widgets).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  return { ...words, laterToday: copy.widgets.comingUp };   // the heading's name in the first build of 23 December
}
