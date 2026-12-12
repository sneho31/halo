/*
  The repository: every read and write the app makes to its database goes through here.
  It converts between database rows and the engine's types, so the engine never sees SQL.
*/
import { asc, eq, lt } from "drizzle-orm";
import type { Commitment, Move, PlanInput, Profile, Session, Task } from "../engine/types";
import { appMeta, changeItems, changeSets, commitments, profile, sessions, tasks } from "./schema";
import type { HaloDb } from "./types";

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
export type Boldness = "ask" | "balanced" | "auto";
export interface Settings { profile: Profile; voice: Voice; boldness: Boldness }

/** Modest defaults, all marked "assumed" until the user confirms them (UX principle O4). */
export const DEFAULT_PROFILE: Profile = {
  wake: 7 * 60, sleep: 23 * 60, workDays: [1, 2, 3, 4, 5], workStart: 9 * 60, workEnd: 17 * 60,
  dailyLimit: 240, restDays: [0], reservePct: 0.3, chronotype: null,
  assumed: ["sleep", "work", "chronotype", "dailyLimit", "restDays"],
};

/* ---------------- profile ---------------- */

/** The user's profile and settings. Creates the default row on first use. */
export function getSettings(db: HaloDb, now = Date.now()): Settings {
  let row = db.select().from(profile).where(eq(profile.id, PROFILE_ID)).get();
  if (!row) {
    saveSettings(db, { profile: DEFAULT_PROFILE, voice: "chatty", boldness: "balanced" }, now);
    row = db.select().from(profile).where(eq(profile.id, PROFILE_ID)).get()!;
  }
  return {
    profile: {
      wake: row.wakeMin, sleep: row.sleepMin, workDays: row.workDays, workStart: row.workStartMin, workEnd: row.workEndMin,
      dailyLimit: row.dailyLimitMin, restDays: row.restDays, reservePct: row.reservePct,
      chronotype: row.chronotype ?? null, assumed: row.assumedFields,
    },
    voice: row.voice, boldness: row.boldness,
  };
}

export function saveSettings(db: HaloDb, s: Settings, now = Date.now()): void {
  const p = s.profile;
  const values = {
    wakeMin: p.wake, sleepMin: p.sleep, workDays: p.workDays, workStartMin: p.workStart, workEndMin: p.workEnd,
    dailyLimitMin: p.dailyLimit, restDays: p.restDays, reservePct: p.reservePct,
    chronotype: p.chronotype ?? null, assumedFields: p.assumed, voice: s.voice, boldness: s.boldness, updatedAt: now,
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
  effortSource: r.effortSource, type: r.taskType, priority: r.priority, createdAt: r.createdAt, doneMin: r.progressMin,
  ...(r.urgent ? { urgent: true } : {}),
  ...(r.firstStep ? { firstStep: r.firstStep } : {}),
  ...(r.sessionsWanted != null ? { sessions: r.sessionsWanted } : {}),
  ...(r.status === "done" ? { done: true } : {}),
  ...(r.learnedFactor != null ? { factor: r.learnedFactor } : {}),
});

export function listTasks(db: HaloDb): Task[] {
  return db.select().from(tasks).orderBy(asc(tasks.deadlineAt)).all().map(toTask);
}

export function getTask(db: HaloDb, id: string): Task | undefined {
  const r = db.select().from(tasks).where(eq(tasks.id, id)).get();
  return r ? toTask(r) : undefined;
}

/** The phone's time zone, saved with each deadline (Blueprint §6.1). */
export const localTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";

export function saveTask(db: HaloDb, t: Task, now = Date.now()): void {
  const values = {
    title: t.title, sourceText: t.source, deadlineAt: t.deadline, deadlineTz: localTz(), effortMin: t.estimate,
    effortSource: t.effortSource, taskType: t.type, priority: t.priority, urgent: !!t.urgent,
    sessionsWanted: t.sessions ?? null, firstStep: t.firstStep ?? null,
    status: (t.done ? "done" : "open") as "done" | "open", progressMin: t.doneMin, learnedFactor: t.factor ?? null, updatedAt: now,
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

/** Everything the engine needs to plan, read from the database. */
export function loadPlanInput(db: HaloDb, now = Date.now()): PlanInput {
  return {
    now, profile: getSettings(db, now).profile, commitments: listCommitments(db),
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

/* ---------------- app meta ---------------- */

export function getMeta(db: HaloDb, key: string): string | undefined {
  return db.select().from(appMeta).where(eq(appMeta.key, key)).get()?.value;
}

export function setMeta(db: HaloDb, key: string, value: string): void {
  db.insert(appMeta).values({ key, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } }).run();
}

/* ---------------- reset ---------------- */

/** Delete everything (demo "First launch"): tasks, sessions, fixed times, history, profile and preferences. */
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
