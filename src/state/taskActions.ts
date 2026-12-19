/*
  What a user can do to a task or one of its sessions. Each action saves the change and re-plans around it in one
  transaction (changeAndReplan), and any of them can be undone with a snapshot taken just before.
*/
import { eq } from "drizzle-orm";
import { deleteCommitment, deleteTask, getOverrides, getSettings, getTask, listCommitments, listSessions, listTasks, savePlan, saveCommitment, saveSettings, saveTask, setOverrides, type Settings } from "../db/repo";
import { sessions } from "../db/schema";
import type { HaloDb } from "../db/types";
import { FREEZE_MIN, isActive } from "../engine/planner";
import { MIN } from "../engine/time";
import type { Commitment, Priority, Session, Task } from "../engine/types";
import { changeAndReplan } from "./service";

const isDone = (s: Session) => s.state === "done" || s.state === "part";
const minutes = (s: Session) => (s.end - s.start) / MIN;

/**
 * Everything an undo needs: all tasks and sessions as they were. A change to the day itself (a fixed time, a day off,
 * a setting) also keeps the fixed times, one-day limits and settings, so Undo puts those back too and never leaves
 * sessions inside a time that is now blocked.
 */
export interface Snapshot { tasks: Task[]; sessions: Session[]; commitments?: Commitment[]; overrides?: Record<string, number>; settings?: Settings }
export const takeSnapshot = (db: HaloDb, withDay = false): Snapshot => ({
  tasks: listTasks(db), sessions: listSessions(db),
  ...(withDay ? { commitments: listCommitments(db), overrides: getOverrides(db), settings: getSettings(db) } : {}),
});
export const restoreSnapshot = (db: HaloDb, snap: Snapshot, now: number): void => {
  if (snap.commitments) {
    const keep = new Set(snap.commitments.map((c) => c.id));
    for (const c of listCommitments(db)) if (!keep.has(c.id)) deleteCommitment(db, c.id);
    for (const c of snap.commitments) saveCommitment(db, c, now);
  }
  if (snap.overrides) setOverrides(db, snap.overrides);
  if (snap.settings) saveSettings(db, snap.settings, now);
  savePlan(db, snap, now);
};

export function removeTask(db: HaloDb, id: string, now: number): void {
  const title = getTask(db, id)?.title ?? "Task";
  changeAndReplan(db, now, `${title} deleted`, (tx) => deleteTask(tx, id));
}

/** Finish a task: its sessions that never happened go away. Reopening plans what is left again. */
export function setTaskDone(db: HaloDb, id: string, done: boolean, now: number): void {
  const t = getTask(db, id);
  if (!t) return;
  changeAndReplan(db, now, `${t.title} ${done ? "finished" : "reopened"}`, (tx) => {
    const keep = done ? listSessions(tx).filter((s) => s.taskId !== id || !isActive(s)) : listSessions(tx);
    savePlan(tx, { tasks: [{ ...t, done }], sessions: keep }, now);
  });
}

/** Mark one session done (its minutes count as progress), or take that back. */
export function setSessionDone(db: HaloDb, id: string, done: boolean, now: number): void {
  const all = listSessions(db);
  const s = all.find((x) => x.id === id);
  const t = s && getTask(db, s.taskId);
  if (!s || !t || isDone(s) === done) return;
  changeAndReplan(db, now, done ? "Session done" : "Session not done", (tx) => {
    if (done) {
      const worked = minutes(s);
      savePlan(tx, { tasks: [{ ...t, doneMin: t.doneMin + worked }], sessions: all.map((x) => (x.id === id ? { ...x, state: "done", worked } : x)) }, now);
    } else {
      const task = { ...t, doneMin: Math.max(0, t.doneMin - (s.worked ?? minutes(s))) };
      const { worked: _worked, ...rest } = s;
      // a time that is already over can't be planned again: drop it, and the engine finds a new one
      const next = s.end > now ? all.map((x) => (x.id === id ? { ...rest, state: "planned" as const } : x)) : all.filter((x) => x.id !== id);
      savePlan(tx, { tasks: [task], sessions: next }, now);
    }
  });
}

export function setSessionPinned(db: HaloDb, id: string, pinned: boolean): void {
  db.update(sessions).set({ pinned }).where(eq(sessions.id, id)).run();
}

export interface PlanEdit { priority?: Priority; /** null = Auto */ sessions?: number | null; firstStep?: string }

export function editTask(db: HaloDb, id: string, edit: PlanEdit, now: number): void {
  const t = getTask(db, id);
  if (!t) return;
  const next: Task = { ...t };
  if (edit.priority) next.priority = edit.priority;
  if (edit.firstStep !== undefined) next.firstStep = edit.firstStep.trim() || undefined;
  if (edit.sessions !== undefined) next.sessions = edit.sessions ?? undefined;
  if (edit.priority === undefined && edit.sessions === undefined) { saveTask(db, next, now); return; }   // wording only: no re-plan
  changeAndReplan(db, now, `${t.title} changed`, (tx) => {
    // a new session count needs the task split again; pinned, started and very near sessions stay where they are
    const keep = edit.sessions === undefined ? listSessions(tx)
      : listSessions(tx).filter((s) => s.taskId !== id || s.state !== "planned" || s.pinned || s.start < now + FREEZE_MIN * MIN);
    savePlan(tx, { tasks: [next], sessions: keep }, now);
  });
}
