/*
  App actions that join the parser's result, the engine and the database.
  Each action reads the current plan, asks the engine for a new one, and saves it in one transaction.
  No UI here, and any database works (expo-sqlite on the phone, sql.js in tests).
*/
import type { Parsed } from "../ai/ruleParser";
import { startNowSession, autoMoveInput, busyIntervalsFor, corrected, diffPlans, isActive, makeRoom, ownShort, ownHoursFirst, ownTime, planAll, planMargin, trimMargins, unpinInside } from "../engine/planner";
import { addDays, atMinutes, dayOf, MIN, planDay } from "../engine/time";
import { planAs } from "./checkin";
import type { Commitment, FitOption, Move, PlanInput, PlanResult, Session, Task } from "../engine/types";
import { setLate, setOverrides, listSessions, listTasks, saveTask, loadPlanInput, newId, recordChangeSet, saveCommitment, savePlan } from "../db/repo";
import type { HaloDb } from "../db/types";

/** Default effort when nothing was said, until the on-phone AI guesses better. */
export const DEFAULT_EFFORT_MIN = 120;

/** What the user changed in the Add sheet before tapping "Plan it". */
export interface TaskEdit { deadline?: number; /** "No deadline": the deadline is a two-week window */ open?: boolean; estimate?: number; urgent?: boolean; sessions?: number; firstStep?: string }

/** A task from what HALO understood (plus the user's edits). Null when it is not a task, or the deadline is still missing. */
export function taskFromParsed(p: Parsed, text: string, now: number, id = newId(), edit: TaskEdit = {}): Task | null {
  const deadline = edit.deadline ?? p.deadline;
  if (p.kind !== "task" || deadline == null) return null;
  const step = edit.firstStep?.trim();
  return {
    id, title: p.title, source: text.trim(), deadline,
    estimate: edit.estimate ?? p.estimate ?? DEFAULT_EFFORT_MIN,
    effortSource: edit.estimate != null || p.effortState === "solid" ? "words" : "guess",
    type: p.type, createdAt: now, doneMin: 0,
    ...(edit.urgent ?? p.urgent ? { urgent: true } : {}),
    ...(edit.open ? { open: true } : {}),
    ...(edit.sessions ? { sessions: edit.sessions } : {}),
    ...(step ? { firstStep: step } : {}),
  };
}

/** A fresh id for a fixed commitment. */
export const newCommitmentId = () => newId();

/** A fixed commitment ("Gym every Tuesday 18:00 to 19:00"), or null if the sentence was a task. */
export function commitmentFromParsed(p: Parsed, id = newId()): Commitment | null {
  if (p.kind !== "commitment" || !p.commitment) return null;
  const c = p.commitment;
  return { id, title: p.title, days: c.days, start: c.start, end: c.end, ...(c.date ? { date: c.date } : {}) };
}

export interface AddResult {
  /** minutes of the task that did not fit before its deadline (0 = all planned) */
  unplaced: number;
  /** minutes the task needs, with the safety margin for optimistic estimates (tasks only) */
  needed?: number;
  /** the fixed time that was saved */
  fixed?: string;
  /** sessions of other tasks that moved to make room */
  moved: Move[];
  /** the tasks whose margin got shorter for this one */
  trimmed?: string[];
  /** sessions moved or margins trimmed to make room: the sessions as they were, for Undo */
  undo?: Session[];
  /** the new plan, not saved yet: the moves need the user's OK first */
  pending?: Session[];
}

/** HALO may move sessions by itself (with Undo) when the change is small: up to 3, all today or tomorrow. Bigger asks first. */
export function mayMove(moved: Move[], now: number): boolean {
  return moved.length <= 3 && moved.every((m) => planDay(m.from) < addDays(planDay(now), 2));
}

/** Move sessions of later-due tasks so that this task fits better. With `ask`, a big change waits: it is one of the ways the card offers (fitOptions). */
export function makeRoomFor(db: HaloDb, taskId: string, now: number, ask = false): AddResult | null {
  const input = loadPlanInput(db, now);
  const task = input.tasks.find((t) => t.id === taskId);
  const room = makeRoom(input, taskId);
  if (!task || !room || (ask && !mayMove(room.moved, now))) return null;
  db.transaction((t) => {
    const tx = t as unknown as HaloDb;
    savePlan(tx, { sessions: room.sessions }, now);
    if (room.moved.length) recordChangeSet(tx, `${task.title} added`, true, room.moved, now);
  });
  return { unplaced: room.unplaced, needed: corrected(task), moved: room.moved, undo: input.sessions };
}

/**
 * Plan a new task around the existing plan and save both together. Margins are HALO's idea, so they give way first, with
 * no question: this task's own, then a little of other tasks' (trimMargins). When the user's own hours still don't fit,
 * later-due tasks make room.
 */
export function addTask(db: HaloDb, asked: Task, now: number): AddResult {
  const input = loadPlanInput(db, now);
  const plan = (t: Task) => planAll({ ...input, tasks: [...input.tasks, t] }, { keepExisting: true });
  let task = asked, { sessions, unplaced } = plan(task);
  if (unplaced[task.id] > 0 && ownTime(task) < corrected(task)) { task = { ...task, margin: 0 }; ({ sessions, unplaced } = plan(task)); }
  const before = sessions;
  const trim = unplaced[task.id] > 0 ? trimMargins({ ...input, tasks: [...input.tasks, task] }, task.id) : null;
  if (trim) sessions = trim.sessions;
  const moved = diffPlans(input.sessions.filter((s) => !trim?.gone.includes(s.id)), sessions, input.tasks, now);
  db.transaction((tx) => {
    savePlan(tx as unknown as HaloDb, { tasks: [task], sessions }, now);
    if (moved.length) recordChangeSet(tx as unknown as HaloDb, `${task.title} added`, true, moved, now);
  });
  const left = trim ? trim.left : unplaced[task.id] ?? 0, room = left > 0 ? makeRoomFor(db, task.id, now, true) : null;
  const trimmed = trim?.from.length ? { trimmed: trim.from, undo: before } : {};
  return room ? { ...room, moved: [...moved, ...room.moved], ...trimmed } : { unplaced: left, needed: corrected(task), moved, ...trimmed };
}

/** Save a fixed commitment and move any planned sessions that now clash with it. */
export function addCommitment(db: HaloDb, c: Commitment, now: number, allow?: (moved: Move[]) => boolean): AddResult {
  const before = loadPlanInput(db, now);
  const busy = busyIntervalsFor(c, now);
  const input = { ...before, commitments: [...before.commitments, c], sessions: unpinInside(before.sessions, busy) };
  const result = ownHoursFirst(input, planAll(input, { keepExisting: true }));
  const moved = diffPlans(before.sessions.filter((s) => !result.gone.has(s.id)), result.sessions, before.tasks, now, busy);
  // too many moves for the Rescheduling setting: the fixed time is saved, the sessions wait for the user's OK
  const ask = moved.length > 0 && !!allow && !allow(moved);
  db.transaction((tx) => {
    saveCommitment(tx as unknown as HaloDb, c, now);
    if (ask) return;
    savePlan(tx as unknown as HaloDb, { sessions: result.sessions }, now);
    if (moved.length) recordChangeSet(tx as unknown as HaloDb, `${c.title} added`, true, moved, now);
  });
  const unplaced = Object.values(result.unplaced).reduce((a, b) => a + b, 0);
  return { unplaced, moved, ...(ask ? { pending: result.sessions } : {}) };
}

/**
 * Change something about the user's day (profile, fixed times), then re-plan around it, all in one transaction.
 * `fresh` (first run only) plans everything again, so each answer shows its effect; nothing "moved", so no history.
 * Sessions that still fit stay; only the ones the change breaks move, and the moves are recorded for Undo.
 */
/** `reflow`: plan the open work again from scratch (kept: started, pinned and the next hour), so new room is used. */
export function changeAndReplan(db: HaloDb, now: number, trigger: string, change: (tx: HaloDb) => void, fresh = false, allow?: (moved: Move[]) => boolean, reflow = false): AddResult {
  let out: AddResult = { unplaced: 0, moved: [] };
  db.transaction((t) => {
    const tx = t as unknown as HaloDb;
    const before = loadPlanInput(tx, now);
    change(tx);
    const input = loadPlanInput(tx, now);
    const result = ownHoursFirst(input, planAll(input, { keepExisting: !fresh && !reflow }));
    // only sessions of tasks that are still open can "move": a deleted or finished task just leaves the plan
    const open = new Set(input.tasks.filter((t) => !t.done).map((t) => t.id));
    const moved = diffPlans(before.sessions.filter((s) => open.has(s.taskId) && !result.gone.has(s.id)), result.sessions, input.tasks, now);
    // too many moves for the Rescheduling setting: the change itself is saved, the moves wait for the user's OK
    if (!fresh && moved.length && allow && !allow(moved)) {
      out = { unplaced: Object.values(result.unplaced).reduce((a, b) => a + b, 0), moved, pending: result.sessions };
      return;
    }
    savePlan(tx, { sessions: result.sessions }, now);
    if (moved.length && !fresh) recordChangeSet(tx, trigger, true, moved, now);
    out = { unplaced: Object.values(result.unplaced).reduce((a, b) => a + b, 0), moved };
  });
  return out;
}

/**
 * Plan moved work again: earliest deadline first, so missed work due sooner may take the place of work due later.
 * Each new session remembers where its work was first planned.
 */
function replanMoved(db: HaloDb, input: PlanInput, sessions: Session[], moved: Session[], now: number, tasks: Task[] = []): void {
  let plan: PlanResult = ownHoursFirst(input, planAll({ ...input, sessions }, { keepExisting: true }));
  const short = input.tasks.filter((t) => (plan.unplaced[t.id] ?? 0) > 0).sort((x, y) => x.deadline - y.deadline);
  for (const t of short) {
    // for the user's own hours a task due later may become "At risk", with more days left to recover;
    // the margin only gets room that costs no other task anything
    for (const yieldLater of ownShort(t, plan.sessions) > 0 ? [true, false] : [false]) {
      const room = (plan.unplaced[t.id] ?? 0) > 0 ? makeRoom({ ...input, sessions: plan.sessions }, t.id, { yieldLater }) : null;
      if (room) plan = { sessions: room.sessions, unplaced: { ...plan.unplaced, [t.id]: room.unplaced } };
    }
  }
  const before = new Set(sessions.map((s) => s.id));
  // the earliest new session of a task inherits the earliest moved one's time, and so on in order
  const from = new Map<string, number[]>();
  for (const s of [...moved].sort((a, b) => a.start - b.start)) from.set(s.taskId, [...(from.get(s.taskId) ?? []), s.start]);
  const out = plan.sessions.map((s) => {
    if (before.has(s.id) || s.state !== "planned") return s;
    const q = from.get(s.taskId);
    return q?.length ? { ...s, movedFrom: q.shift()! } : s;
  });
  savePlan(db, { tasks, sessions: out }, now);
}

/**
 * A new day: sessions from earlier days that nobody marked done are carried forward, quietly
 * (no message, no blame, no counter). Each becomes "moved" and the work left is planned again.
 * Today's own unmarked sessions wait for the evening check-in. Safe to run on every app start.
 */
/** How far ahead a task with no deadline is planned. */
export const OPEN_DAYS = 14;
/** The planning window of a task with no deadline: the end of the day two weeks from now. */
export const openWindow = (now: number) => atMinutes(addDays(now, OPEN_DAYS), 1439);

/**
 * Tasks with no deadline keep their window two weeks ahead: once it is closer than 10 days it moves out again.
 * Only the window moves (no re-plan): sessions already planned stay valid, and the next re-plan uses the room.
 */
export function rollOpenTasks(db: HaloDb, now: number): void {
  for (const t of listTasks(db)) if (t.open && !t.done && t.deadline < addDays(now, 10)) saveTask(db, { ...t, deadline: openWindow(now) }, now);
}

export function carryForward(db: HaloDb, now: number): number {
  const input = loadPlanInput(db, now);
  const today = dayOf(now, input.profile);
  const stale = input.sessions.filter((s) => (s.state === "planned" || s.state === "started") && s.end <= now && dayOf(s.start, input.profile) < today);
  if (!stale.length) return 0;
  const gone = new Set(stale.map((s) => s.id));
  replanMoved(db, input, input.sessions.map((s) => (gone.has(s.id) ? { ...s, state: "moved" as const, pinned: false } : s)), stale, now);
  return stale.length;
}

/** Today's sessions the check-in asks about: begun or over, and not answered yet. */
export function toCheck(input: PlanInput, now: number): Session[] {
  const today = dayOf(now, input.profile);
  return input.sessions.filter((s) => isActive(s) && s.start < now && dayOf(s.start, input.profile) === today).sort((a, b) => a.start - b.start);
}

/**
 * The evening check-in: for each task, how far along the whole task is now, in percent. The task's
 * progress becomes that share of its total time. Progress made today fills today's sessions in order (all of a
 * session = done, some = part done, none = moved forward); 100 % finishes the task. Whatever is still owed is planned
 * again from tomorrow: more sessions when behind, fewer when ahead. Tasks without an answer move forward next morning.
 */
export function checkIn(db: HaloDb, now: number, percent: Record<string, number>): { done: number; part: number; moved: number; finished: number } {
  const input = loadPlanInput(db, now);
  const asked = toCheck(input, now);
  const tasks = new Map(input.tasks.map((t) => [t.id, { ...t }]));
  const change = new Map<string, Session>();
  const gone = new Set<string>();
  const moved: Session[] = [];
  const count = { done: 0, part: 0, moved: 0, finished: 0 };
  for (const [taskId, pct0] of Object.entries(percent)) {
    const t = tasks.get(taskId);
    const list = asked.filter((s) => s.taskId === taskId);
    if (!t || !list.length) continue;
    const pct = Math.min(100, Math.max(0, pct0));
    const total = corrected(t);
    // the last stretch is planned a little longer than the answer suggests (planAs in checkin.ts)
    const now15 = pct >= 100 ? Math.max(total, t.doneMin) : Math.round((total * planAs(pct)) / 100);
    let left = Math.max(0, now15 - t.doneMin);   // made today (none if the answer went backwards)
    t.doneMin = now15;
    if (pct >= 100) { t.done = true; count.finished++; }
    list.forEach((s, i) => {
      const len = (s.end - s.start) / MIN;
      const give = i === list.length - 1 && left > len ? left : Math.min(len, left);
      left -= give;
      if (give <= 0) { change.set(s.id, { ...s, state: "moved", pinned: false }); if (pct < 100) moved.push(s); count.moved++; }
      else { change.set(s.id, { ...s, state: give >= len ? "done" : "part", worked: give }); count[give >= len ? "done" : "part"]++; }
    });
    // a finished task keeps no later sessions; otherwise its later sessions are planned again from what is owed now,
    // so being behind adds time and being ahead takes some away (pinned ones stay where the user put them)
    // (a session under way, or later tonight, is left alone; only the days from tomorrow are planned again)
    const fromTomorrow = addDays(dayOf(now, input.profile), 1);
    for (const s of input.sessions) if (s.taskId === t.id && s.state === "planned" && !change.has(s.id) && (pct >= 100 ? s.start >= now : !s.pinned && s.start >= fromTomorrow)) gone.add(s.id);
  }
  const sessions = input.sessions.filter((s) => !gone.has(s.id)).map((s) => change.get(s.id) ?? s);
  const changed = [...tasks.values()].filter((t) => { const o = input.tasks.find((x) => x.id === t.id)!; return t.doneMin !== o.doneMin || !!t.done !== !!o.done; });
  // the day is over for the user: the rest is planned from tomorrow, never tonight
  const tomorrow = Math.max(now, addDays(dayOf(now, input.profile), 1));
  replanMoved(db, { ...input, now: tomorrow, tasks: [...tasks.values()] }, sessions, moved, now, changed);
  return count;
}

/** "Start" on a reminder: the session is under way. */
export function startSession(db: HaloDb, id: string, now: number): void {
  const input = loadPlanInput(db, now);
  const s = input.sessions.find((x) => x.id === id);
  if (!s || s.state !== "planned") return;
  savePlan(db, { sessions: input.sessions.map((x) => (x.id === id ? { ...x, state: "started" as const } : x)) }, now);
}

/**
 * Move, letting HALO choose (also "Move" on a reminder): this session's time is given up and its work is
 * planned again somewhere else, never in the same slot. Returns the session that took its place, or null when
 * there was no room before the deadline.
 */
export function moveSession(db: HaloDb, id: string, now: number): Session | null | undefined {
  const input = loadPlanInput(db, now);
  const s = input.sessions.find((x) => x.id === id);
  if (!s || !isActive(s)) return undefined;
  const auto = autoMoveInput(input, id);   // its old time is blocked for this re-plan only
  replanMoved(db, auto, auto.sessions, [s], now);
  return listSessions(db).filter((x) => x.taskId === s.taskId && x.movedFrom === s.start && isActive(x)).sort((a, b) => a.start - b.start)[0] ?? null;
}

/** Move to a time the user picked (from the free times moveSlots offers). Pinned, so later re-plans leave it there. */
export function moveSessionTo(db: HaloDb, id: string, start: number, now: number): Session | undefined {
  const input = loadPlanInput(db, now);
  const s = input.sessions.find((x) => x.id === id);
  if (!s || !isActive(s)) return undefined;
  const moved: Session = { ...s, start, end: start + (s.end - s.start), pinned: true, movedFrom: s.movedFrom ?? s.start };
  savePlan(db, { sessions: input.sessions.map((x) => (x.id === id ? moved : x)) }, now);
  return moved;
}

export type FocusEnd = "done" | "part" | "task";

/**
 * The end of a focus session. The minutes the timer measured count as progress and are kept for effort
 * calibration. "done": this session is finished (any time still owed is planned again). "part": the same, but
 * marked part done. "task": the whole task is finished and its other sessions go away.
 */
export function endFocus(db: HaloDb, sessionId: string, result: FocusEnd, focusedMin: number, now: number): Task | undefined {
  const input = loadPlanInput(db, now);
  const s = input.sessions.find((x) => x.id === sessionId);
  const t = s && input.tasks.find((x) => x.id === s.taskId);
  if (!s || !t) return undefined;
  const worked = Math.max(5, Math.round(focusedMin));
  let task: Task = { ...t, doneMin: t.doneMin + worked };
  if (result === "task") task = { ...task, done: true, doneMin: Math.max(task.doneMin, corrected(t)) };
  let sessions = input.sessions.map((x) => (x.id === s.id ? { ...x, state: result === "part" ? ("part" as const) : ("done" as const), worked, timed: worked } : x));
  if (result === "task") sessions = sessions.filter((x) => x.taskId !== t.id || x.id === s.id || !isActive(x));
  replanMoved(db, { ...input, tasks: input.tasks.map((x) => (x.id === t.id ? task : x)) }, sessions, [], now, [task]);
  return task;
}

/**
 * One of the ways to make a task fit (from fitOptions): a smaller margin, longer days, a rest day used
 * once, a later deadline, or a session right now. Each was already checked by re-planning, so it works. "Plan what fits" changes
 * nothing. Returns the session started for "Do it now".
 */
export function applyFit(db: HaloDb, taskId: string, opt: FitOption, now: number): Session | null {
  const input = loadPlanInput(db, now);
  const task = input.tasks.find((t) => t.id === taskId);
  if (!task || opt.acceptRisk) return null;
  if (opt.startNow) {
    const s = startNowSession(input, task);
    if (!s) return null;
    savePlan(db, { sessions: [...input.sessions, s] }, now);
    return s;
  }
  if (opt.margin != null) {
    const { task: t, plan } = planMargin(input, task, opt.margin);
    savePlan(db, { tasks: [t], sessions: plan.sessions }, now);
    return null;
  }
  if (opt.moves) { makeRoomFor(db, taskId, now); return null; }
  if (opt.deadline) {
    const t = { ...task, deadline: opt.deadline };
    replanMoved(db, { ...input, tasks: input.tasks.map((x) => (x.id === taskId ? t : x)) }, input.sessions, [], now, [t]);
    return null;
  }
  // longer days, a rest day or a late night: the new time is for this task first, as the card tested it, and nothing else moves
  const overrides = { ...input.overrides, ...(opt.overrides ?? {}) };
  if (opt.overrides) setOverrides(db, overrides);
  if (opt.late) setLate(db, opt.late);
  const profile = opt.late ? { ...input.profile, late: opt.late } : input.profile;
  savePlan(db, { sessions: planAll({ ...input, profile, overrides }, { keepExisting: true, first: taskId }).sessions }, now);
  return null;
}

/**
 * The user's calendar changed (connected, an event added or moved, an answer to "Can I plan here?"): re-plan around
 * it in one transaction. A new busy event wins over an older pin, as a new fixed time does; only sessions that now
 * clash move, and the moves are recorded for Undo (or wait for the user's OK, as with any other change).
 */
export function replanForCalendar(db: HaloDb, now: number, trigger: string, busy: [number, number][], allow?: (moved: Move[]) => boolean): AddResult {
  let out: AddResult = { unplaced: 0, moved: [] };
  db.transaction((t) => {
    const tx = t as unknown as HaloDb;
    const input = loadPlanInput(tx, now);
    const next = { ...input, sessions: unpinInside(input.sessions, busy) }, result = ownHoursFirst(next, planAll(next, { keepExisting: true }));
    const open = new Set(input.tasks.filter((x) => !x.done).map((x) => x.id));
    const moved = diffPlans(input.sessions.filter((s) => open.has(s.taskId) && !result.gone.has(s.id)), result.sessions, input.tasks, now, busy);
    const unplaced = Object.values(result.unplaced).reduce((a, b) => a + b, 0);
    if (moved.length && allow && !allow(moved)) { out = { unplaced, moved, pending: result.sessions }; return; }
    savePlan(tx, { sessions: result.sessions }, now);
    if (moved.length) recordChangeSet(tx, trigger, true, moved, now);
    out = { unplaced, moved };
  });
  return out;
}

/** "Apply changes": save the plan the user approved. */
export function approvePlan(db: HaloDb, pending: Session[], trigger: string, moved: Move[], now: number): void {
  db.transaction((tx) => {
    savePlan(tx as unknown as HaloDb, { sessions: pending }, now);
    recordChangeSet(tx as unknown as HaloDb, trigger, true, moved, now);
  });
}

/** "Keep old plan" or "Undo": these sessions stay where they were, pinned, so the next re-plan leaves them alone. */
export function keepSessions(db: HaloDb, ids: string[], now: number): void {
  const want = new Set(ids);
  savePlan(db, { sessions: listSessions(db).map((s) => (want.has(s.id) && isActive(s) ? { ...s, pinned: true } : s)) }, now);
}

/** Undo one move: the new session goes, the old one comes back where it was, pinned. */
export function undoOneMove(db: HaloDb, move: Move, old: Session, now: number): void {
  const rest = listSessions(db).filter((s) => s.id !== move.newId && s.id !== old.id);
  savePlan(db, { sessions: [...rest, { ...old, state: "planned", pinned: true }] }, now);
}

/** A timer that was reset: the session is planned again, as if it was never started. */
export function unstartSession(db: HaloDb, id: string, now: number): void {
  const input = loadPlanInput(db, now);
  if (!input.sessions.some((x) => x.id === id && x.state === "started")) return;
  savePlan(db, { sessions: input.sessions.map((x) => (x.id === id ? { ...x, state: "planned" as const } : x)) }, now);
}
