/*
  What a user can do to a task or one of its sessions. Each action saves the change and re-plans around it in one
  transaction (changeAndReplan), and any of them can be undone with a snapshot taken just before.
*/
import { eq } from "drizzle-orm";
import { deleteCommitment, deleteTask, getMine, setMine, getOverrides, getSettings, getTask, listCommitments, listSessions, listTasks, loadPlanInput, savePlan, saveCommitment, saveSettings, saveTask, setOverrides, type Settings, setLate } from "../db/repo";
import { sessions } from "../db/schema";
import type { HaloDb } from "../db/types";
import { isActive, planMargin, splitAgain } from "../engine/planner";
import { MIN } from "../engine/time";
import type { Commitment, Mine, Session, Task } from "../engine/types";
import { changeAndReplan } from "./service";

const isDone = (s: Session) => s.state === "done" || s.state === "part";
const minutes = (s: Session) => (s.end - s.start) / MIN;

/**
 * Everything an undo needs: all tasks and sessions as they were. A change to the day itself (a fixed time, a day off,
 * a setting) also keeps the fixed times, one-day limits and settings, so Undo puts those back too and never leaves
 * sessions inside a time that is now blocked.
 */
export interface Snapshot { tasks: Task[]; sessions: Session[]; commitments?: Commitment[]; overrides?: Record<string, number>; settings?: Settings; /** the reminders, when one of them was changed */ mine?: Mine[] }
export const takeSnapshot = (db: HaloDb, withDay = false): Snapshot => ({
  tasks: listTasks(db), sessions: listSessions(db),
  ...(withDay ? { commitments: listCommitments(db), overrides: getOverrides(db), settings: getSettings(db) } : {}),
});
/** The same for a change to a reminder. */
export const mineSnapshot = (db: HaloDb): Snapshot => ({ ...takeSnapshot(db), mine: getMine(db) });
export const restoreSnapshot = (db: HaloDb, snap: Snapshot, now: number): void => {
  if (snap.commitments) {
    const keep = new Set(snap.commitments.map((c) => c.id));
    for (const c of listCommitments(db)) if (!keep.has(c.id)) deleteCommitment(db, c.id);
    for (const c of snap.commitments) saveCommitment(db, c, now);
  }
  if (snap.mine) setMine(db, snap.mine);
  if (snap.overrides) setOverrides(db, snap.overrides);
  if (snap.settings) { saveSettings(db, snap.settings, now); setLate(db, snap.settings.profile.late ?? null); }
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

/** The sessions of a task whose time is over and that nobody marked. Earlier days move forward by themselves, so these are from today. */
export const missedOf = (list: Session[], taskId: string, now: number): Session[] =>
  list.filter((s) => s.taskId === taskId && isActive(s) && s.end <= now).sort((a, b) => a.start - b.start);

/** The user said which of those sessions they did: these count as progress, and the work of the others is planned again. */
export function settleMissed(db: HaloDb, taskId: string, asked: string[], did: string[], now: number): void {
  const all = listSessions(db), t = getTask(db, taskId), missed = missedOf(all, taskId, now).filter((s) => asked.includes(s.id));
  if (!t || !missed.length) return;
  const open = new Set(missed.map((s) => s.id)), done = new Set(did);
  const worked = missed.filter((s) => done.has(s.id)).reduce((a, s) => a + minutes(s), 0);
  changeAndReplan(db, now, `${t.title} changed`, (tx) => savePlan(tx, {
    tasks: [{ ...t, doneMin: t.doneMin + worked }],
    sessions: all.map((s) => (!open.has(s.id) ? s : done.has(s.id) ? { ...s, state: "done" as const, worked: minutes(s) } : { ...s, state: "moved" as const, pinned: false })),
  }, now));
}

export function setSessionPinned(db: HaloDb, id: string, pinned: boolean): void {
  db.update(sessions).set({ pinned }).where(eq(sessions.id, id)).run();
}

export interface PlanEdit {
  urgent?: boolean; /** null = Auto */ sessions?: number | null; firstStep?: string;
  /** what the task is called, when it is due (ms), and how long it takes (minutes, the user's own number) */
  title?: string; deadline?: number; estimate?: number;
  /** true: no deadline (the deadline is then a two-week window); false: the deadline above is a real one */
  open?: boolean;
  /** minutes of margin to keep (0 = none); null = HALO's usual margin again */
  margin?: number | null;
}

/** Edits that change where the work goes: they re-plan. A name or a first step is wording only. */
const replans = (e: PlanEdit) => e.urgent !== undefined || e.sessions !== undefined || e.deadline !== undefined || e.estimate !== undefined || e.margin !== undefined;

export function editTask(db: HaloDb, id: string, edit: PlanEdit, now: number): void {
  const t = getTask(db, id);
  if (!t) return;
  const next: Task = { ...t };
  if (edit.urgent !== undefined) { if (edit.urgent) next.urgent = true; else delete next.urgent; }
  if (edit.firstStep !== undefined) next.firstStep = edit.firstStep.trim() || undefined;
  if (edit.sessions !== undefined) next.sessions = edit.sessions ?? undefined;
  if (edit.title !== undefined && edit.title.trim()) next.title = edit.title.trim();
  if (edit.deadline !== undefined) next.deadline = edit.deadline;
  if (edit.open !== undefined) { if (edit.open) next.open = true; else delete next.open; }
  if (edit.estimate !== undefined) { next.estimate = edit.estimate; next.effortSource = "words"; delete next.margin; }   // a new length gets HALO's usual margin again
  if (!replans(edit)) { saveTask(db, next, now); return; }   // wording only: no re-plan
  // a new count, deadline or length needs the task split again; pinned, started and very near sessions stay where they are
  const resplit = edit.sessions !== undefined || edit.deadline !== undefined || edit.estimate !== undefined;
  changeAndReplan(db, now, `${t.title} changed`, (tx) => {
    if (edit.margin !== undefined) {
      const { task, plan } = planMargin(loadPlanInput(tx, now), next, edit.margin ?? undefined);
      savePlan(tx, { tasks: [task], sessions: plan.sessions }, now);
      return;
    }
    savePlan(tx, { tasks: [next], sessions: resplit ? splitAgain(listSessions(tx), id, now) : listSessions(tx) }, now);
  });
}
