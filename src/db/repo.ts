/*
  The repository: every read and write the app makes to its database goes through here.
  It converts between database rows and the engine's types, so the engine never sees SQL.
*/
import { asc, eq, lt } from "drizzle-orm";
import { addDays, dayKey } from "../engine/time";
import type { Commitment, LateNight, Mine, Move, PlanInput, Profile, Session, Task } from "../engine/types";
import { appMeta, changeItems, changeSets, commitments, profile, sessions, tasks } from "./schema";
import type { HaloDb } from "./types";
import { calCommitments } from "../calendar/rules";
import { NO_CALENDAR, type CalEvent, type CalSettings, type Choices, type Later } from "../calendar/types";

const PROFILE_ID = "me";
export const CHANGE_SET_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

/** A random id (UUID v4 format). Local data only, so Math.random is enough. */
export function newId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export type Voice = "chatty" | "quiet" | "off";
export interface Settings { profile: Profile; voice: Voice }

/**
 * Modest defaults, all marked "assumed" until the user confirms them. Sleep is the only time that is
 * guessed: nobody works until they say so, and 9:00 to 17:00 is just where the hours start once they add a day.
 */
export const DEFAULT_PROFILE: Profile = {
  wake: 7 * 60, sleep: 23 * 60, workDays: [], workStart: 9 * 60, workEnd: 17 * 60,
  dailyLimit: 240, restDays: [0], reservePct: 0.3, chronotype: null,
  assumed: ["sleep", "work", "chronotype", "dailyLimit", "restDays"],
};

/* ---------------- profile ---------------- */

/** The user's profile and settings. Creates the default row on first use. */
export function getSettings(db: HaloDb, now = Date.now()): Settings {
  let row = db.select().from(profile).where(eq(profile.id, PROFILE_ID)).get();
  if (!row) {
    saveSettings(db, { profile: DEFAULT_PROFILE, voice: "chatty" }, now);
    row = db.select().from(profile).where(eq(profile.id, PROFILE_ID)).get()!;
  }
  return {
    profile: {
      wake: row.wakeMin, sleep: row.sleepMin, workDays: row.workDays, workStart: row.workStartMin, workEnd: row.workEndMin,
      dailyLimit: row.dailyLimitMin, restDays: row.restDays, reservePct: row.reservePct,
      chronotype: row.chronotype ?? null, assumed: row.assumedFields,
      ...(lateOf(db, now) ? { late: lateOf(db, now) } : {}),
    },
    voice: row.voice,
  };
}

/** The first version guessed work from Monday to Friday, 9:00 to 17:00. Hours nobody confirmed are taken out, once. */
export function dropGuessedWork(db: HaloDb, now = Date.now()): void {
  if (getMeta(db, "workGuess")) return;
  setMeta(db, "workGuess", "gone");
  const s = getSettings(db, now);
  if (!s.profile.workDays.length || !s.profile.assumed.includes("work")) return;
  saveSettings(db, { ...s, profile: { ...s.profile, workDays: [] } }, now);
  // "I guessed you work from 9:00 to 17:00" may have been asked before; "do you have fixed hours?" is a new question
  setMeta(db, "asked", (getMeta(db, "asked") ?? "").split(",").filter((x) => x && x !== "work").join(","));
}

/**
 * The late night (the all-nighter option), kept in app_meta "late" rather than the profile row: it is one dated
 * exception. Kept until the day after it, which still starts later; then it is gone by itself.
 */
function lateOf(db: HaloDb, now: number): LateNight | undefined {
  try {
    const v = JSON.parse(getMeta(db, "late") || "null") as LateNight | null;
    if (v && typeof v.day === "string" && typeof v.until === "number" && v.day >= dayKey(addDays(now, -1))) return v;
  } catch { /* old or broken value */ }
  return undefined;
}
export function setLate(db: HaloDb, late: LateNight | null): void {
  setMeta(db, "late", late ? JSON.stringify(late) : "");
}

export function saveSettings(db: HaloDb, s: Settings, now = Date.now()): void {
  const p = s.profile;
  const values = {
    wakeMin: p.wake, sleepMin: p.sleep, workDays: p.workDays, workStartMin: p.workStart, workEndMin: p.workEnd,
    dailyLimitMin: p.dailyLimit, restDays: p.restDays, reservePct: p.reservePct,
    chronotype: p.chronotype ?? null, assumedFields: p.assumed, voice: s.voice, boldness: "balanced" as const, updatedAt: now,
  };
  db.insert(profile).values({ id: PROFILE_ID, createdAt: now, ...values })
    .onConflictDoUpdate({ target: profile.id, set: values }).run();
}

/* ---------------- fixed commitments ---------------- */

export function listCommitments(db: HaloDb): Commitment[] {
  return db.select().from(commitments).orderBy(asc(commitments.startMin)).all().map((r) => ({
    id: r.id, title: r.title, days: r.days, start: r.startMin, end: r.endMin, ...(r.date ? { date: r.date } : {}),
  }));
}

export function saveCommitment(db: HaloDb, c: Commitment, now = Date.now()): void {
  const values = { title: c.title, days: c.days, date: c.date ?? null, startMin: c.start, endMin: c.end, updatedAt: now };
  db.insert(commitments).values({ id: c.id, createdAt: now, ...values })
    .onConflictDoUpdate({ target: commitments.id, set: values }).run();
}

export function deleteCommitment(db: HaloDb, id: string): void {
  db.delete(commitments).where(eq(commitments.id, id)).run();
}

/* ---------------- tasks ---------------- */

type TaskRow = typeof tasks.$inferSelect;
const toTask = (r: TaskRow): Task => ({
  id: r.id, title: r.title, source: r.sourceText, deadline: r.deadlineAt, estimate: r.effortMin,
  effortSource: r.effortSource, type: r.taskType, createdAt: r.createdAt, doneMin: r.progressMin,
  ...(r.urgent ? { urgent: true } : {}),
  ...(r.firstStep ? { firstStep: r.firstStep } : {}),
  ...(r.sessionsWanted != null ? { sessions: r.sessionsWanted } : {}),
  ...(r.status === "done" ? { done: true } : {}),
  ...(r.learnedFactor != null ? { factor: r.learnedFactor } : {}),
  ...(r.openEnded ? { open: true } : {}),
  ...(r.marginMin != null ? { margin: r.marginMin } : {}),
});

export function listTasks(db: HaloDb): Task[] {
  return db.select().from(tasks).orderBy(asc(tasks.deadlineAt)).all().map(toTask);
}

export function getTask(db: HaloDb, id: string): Task | undefined {
  const r = db.select().from(tasks).where(eq(tasks.id, id)).get();
  return r ? toTask(r) : undefined;
}

/** The phone's time zone, saved with each deadline. */
export const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";

export function saveTask(db: HaloDb, t: Task, now = Date.now()): void {
  const values = {
    title: t.title, sourceText: t.source, deadlineAt: t.deadline, deadlineTz: localTz(), effortMin: t.estimate,
    effortSource: t.effortSource, taskType: t.type, priority: (t.urgent ? "high" : "normal") as "high" | "normal", urgent: !!t.urgent,
    sessionsWanted: t.sessions ?? null, firstStep: t.firstStep ?? null,
    status: (t.done ? "done" : "open") as "done" | "open", progressMin: t.doneMin, learnedFactor: t.factor ?? null, openEnded: !!t.open, marginMin: t.margin ?? null, updatedAt: now,
  };
  db.insert(tasks).values({ id: t.id, createdAt: t.createdAt, ...values })
    .onConflictDoUpdate({ target: tasks.id, set: values }).run();
}

/** Deleting a task also deletes its sessions (foreign key cascade). */
export function deleteTask(db: HaloDb, id: string): void {
  db.delete(tasks).where(eq(tasks.id, id)).run();
}

/* ---------------- sessions and plans ---------------- */

type SessionRow = typeof sessions.$inferSelect;
const toSession = (r: SessionRow): Session => ({
  id: r.id, taskId: r.taskId, start: r.startAt, end: r.endAt, state: r.state, reason: r.reason, more: r.reasonDetail,
  ...(r.pinned ? { pinned: true } : {}),
  ...(r.movedFrom != null ? { movedFrom: r.movedFrom } : {}),
  ...(r.workedMin != null ? { worked: r.workedMin } : {}),
  ...(r.timedMin != null ? { timed: r.timedMin } : {}),
});
const sessionValues = (s: Session, now: number) => ({
  id: s.id, taskId: s.taskId, startAt: s.start, endAt: s.end, state: s.state, pinned: !!s.pinned,
  movedFrom: s.movedFrom ?? null, workedMin: s.worked ?? null, timedMin: s.timed ?? null, reason: s.reason, reasonDetail: s.more,
  createdAt: now, updatedAt: now,
});

export function listSessions(db: HaloDb): Session[] {
  return db.select().from(sessions).orderBy(asc(sessions.startAt)).all().map(toSession);
}

/**
 * Save a whole new plan in ONE transaction: the given tasks are saved and the session list is replaced.
 * If anything fails, nothing changes, so the plan on screen and the plan on disk never disagree.
 */
export function savePlan(db: HaloDb, plan: { tasks?: Task[]; sessions: Session[] }, now = Date.now()): void {
  db.transaction((tx) => {
    for (const t of plan.tasks ?? []) saveTask(tx as unknown as HaloDb, t, now);
    tx.delete(sessions).run();
    for (const s of plan.sessions) tx.insert(sessions).values(sessionValues(s, now)).run();
  });
}

/** Everything the engine needs to plan, read from the database. Busy calendar events count as fixed times. */
export function loadPlanInput(db: HaloDb, now = Date.now()): PlanInput {
  return {
    now, profile: getSettings(db, now).profile, commitments: [...listCommitments(db), ...calendarBlocks(db)],
    tasks: listTasks(db), sessions: listSessions(db), overrides: getOverrides(db),
  };
}

/** Days the user made longer once ("Make Thu, Fri longer", "Work 1 h on Sunday"): day -> minutes that day may hold. */
export function getOverrides(db: HaloDb): Record<string, number> {
  try { return JSON.parse(getMeta(db, "overrides") ?? "{}") as Record<string, number>; } catch { return {}; }
}
export function setOverrides(db: HaloDb, o: Record<string, number>): void {
  setMeta(db, "overrides", JSON.stringify(o));
}

/* ---------------- the user's own reminders ---------------- */

/** Kept as one small list in app_meta "mine": there are only ever a few, and the planner doesn't need them. */
export const getMine = (db: HaloDb): Mine[] => readMeta<Mine[]>(db, "mine", [], Array.isArray);
export const setMine = (db: HaloDb, list: Mine[]) => setMeta(db, "mine", JSON.stringify(list));

/* ---------------- change sets (for Undo) ---------------- */

export interface ChangeSet { id: string; trigger: string; applied: boolean; createdAt: number; moves: Move[] }

/** Record one re-plan and the sessions it moved, so each move can be undone for 7 days. */
export function recordChangeSet(db: HaloDb, trigger: string, applied: boolean, moves: Move[], now = Date.now()): string {
  const id = newId();
  db.transaction((tx) => {
    tx.insert(changeSets).values({ id, trigger, applied, createdAt: now }).run();
    for (const m of moves) {
      tx.insert(changeItems).values({
        id: newId(), changeSetId: id, sessionId: m.oldId, taskId: m.taskId,
        oldStartAt: m.from, oldEndAt: m.fromEnd, newStartAt: m.to ?? null, newEndAt: m.toEnd ?? null, reason: m.why,
      }).run();
    }
  });
  return id;
}

export function listChangeSets(db: HaloDb): ChangeSet[] {
  const sets = db.select().from(changeSets).orderBy(asc(changeSets.createdAt)).all();
  const titles = new Map(listTasks(db).map((t) => [t.id, t.title]));
  return sets.map((cs) => ({
    ...cs,
    moves: db.select().from(changeItems).where(eq(changeItems.changeSetId, cs.id)).all().map((i) => ({
      taskId: i.taskId, title: titles.get(i.taskId) ?? "Task", oldId: i.sessionId,
      from: i.oldStartAt, fromEnd: i.oldEndAt, why: i.reason,
      ...(i.newStartAt != null ? { to: i.newStartAt, toEnd: i.newEndAt ?? undefined } : {}),
    })),
  }));
}

/** Change sets older than 7 days can no longer be undone; their items go with them (cascade). */
export function pruneChangeSets(db: HaloDb, now = Date.now()): number {
  const old = db.select({ id: changeSets.id }).from(changeSets).where(lt(changeSets.createdAt, now - CHANGE_SET_DAYS * DAY)).all();
  if (old.length) db.delete(changeSets).where(lt(changeSets.createdAt, now - CHANGE_SET_DAYS * DAY)).run();
  return old.length;
}

/* ---------------- the connected calendar ---------------- */

// parsed once per saved value: the plan is loaded after every action, and a calendar can hold a few hundred events
const memo = new Map<string, { raw: string; value: unknown }>();
function readMeta<T>(db: HaloDb, key: string, fallback: T, ok: (v: unknown) => boolean): T {
  const raw = getMeta(db, key) ?? "";
  const hit = memo.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  let value: T = fallback;
  try { const v = raw ? JSON.parse(raw) : fallback; if (ok(v)) value = v as T; } catch { /* old or broken value */ }
  memo.set(key, { raw, value });
  return value;
}
const isObj = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v);

/** The calendar connection (app_meta "calendar"); not connected when there is none. */
export const getCal = (db: HaloDb): CalSettings => ({ ...NO_CALENDAR, ...readMeta<Partial<CalSettings>>(db, "calendar", NO_CALENDAR, isObj) });
export const setCal = (db: HaloDb, s: CalSettings) => setMeta(db, "calendar", JSON.stringify(s));
/** The events HALO last read (the next 90 days), kept so the plan works offline and after a restart. */
export const getCalEvents = (db: HaloDb): CalEvent[] => readMeta<CalEvent[]>(db, "calEvents", [], Array.isArray);
export const setCalEvents = (db: HaloDb, list: CalEvent[]) => setMeta(db, "calEvents", JSON.stringify(list));
/** The user's answers about unclear events, by event or series. */
export const getCalChoices = (db: HaloDb): Choices => readMeta<Choices>(db, "calChoices", {}, isObj);
export const setCalChoices = (db: HaloDb, c: Choices) => setMeta(db, "calChoices", JSON.stringify(c));
/** "Ask me later": when to ask again, by event or series. */
export const getCalLater = (db: HaloDb): Later => readMeta<Later>(db, "calLater", {}, isObj);
export const setCalLater = (db: HaloDb, l: Later) => setMeta(db, "calLater", JSON.stringify(l));

/** Busy calendar events as fixed blocks for the planner (none when no calendar is connected). */
export function calendarBlocks(db: HaloDb): Commitment[] {
  const s = getCal(db);
  return s.connected ? calCommitments(getCalEvents(db), s, getCalChoices(db)) : [];
}

/** Forget the calendar: the connection, its events and the answers. */
export function clearCal(db: HaloDb): void {
  for (const k of ["calendar", "calEvents", "calChoices", "calLater", "calSig", "calDemo"]) setMeta(db, k, "");
}

/* ---------------- app meta ---------------- */

export function getMeta(db: HaloDb, key: string): string | undefined {
  return db.select().from(appMeta).where(eq(appMeta.key, key)).get()?.value;
}

export function setMeta(db: HaloDb, key: string, value: string): void {
  db.insert(appMeta).values({ key, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } }).run();
}

/* ---------------- reset ---------------- */

/** Delete everything (demo "First launch"): tasks, sessions, fixed times, history, profile and preferences. */
/** Delete the plan (tasks, sessions, fixed times, change history) but keep the profile and settings. For the demo reset. */
export function wipePlan(db: HaloDb): void {
  db.transaction((tx) => {
    tx.delete(changeItems).run();
    tx.delete(changeSets).run();
    tx.delete(sessions).run();
    tx.delete(tasks).run();
    tx.delete(commitments).run();
    setMine(tx as unknown as HaloDb, []);
  });
}

export function wipeAll(db: HaloDb): void {
  db.transaction((tx) => {
    tx.delete(changeItems).run();
    tx.delete(changeSets).run();
    tx.delete(sessions).run();
    tx.delete(tasks).run();
    tx.delete(commitments).run();
    tx.delete(profile).run();
    tx.delete(appMeta).run();
  });
}
