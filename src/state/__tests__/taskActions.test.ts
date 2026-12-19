import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import { getTask, listChangeSets, listSessions, listTasks, loadPlanInput } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { MIN } from "../../engine/time";
import { seedLines } from "../demo";

// fixed starting data, so these tests never change when the demo week does
const WEEK = ["Gym every Tuesday and Thursday 7:00 to 8:00", "Call the bank tomorrow, 30 minutes", "Client proposal by Friday, about 5 hours", "Read chapter 4 by Saturday, 2 hours", "Weekly groceries by Sunday, 45 minutes"];
import { editTask, removeTask, restoreSnapshot, setSessionDone, setSessionPinned, setTaskDone, takeSnapshot } from "../taskActions";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });

const now = new Date(2026, 10, 30, 19, 20).getTime();   // Mon 30 Nov 2026, 19:20
function demo() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  seedLines(db, now, WEEK);
  return { db, id: listTasks(db).find((t) => t.title === "Client proposal")!.id };
}
const of = (db: HaloDb, id: string) => listSessions(db).filter((s) => s.taskId === id);
const planned = (db: HaloDb, id: string) => of(db, id).filter(isActive).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
const keepsRules = (db: HaloDb) => expect(problems(loadPlanInput(db, now), listSessions(db))).toEqual([]);

test("deleting a task removes it and its sessions, without reporting them as moved; undo brings both back", () => {
  const { db, id } = demo();
  const snap = takeSnapshot(db), changes = listChangeSets(db).length;
  removeTask(db, id, now);
  expect(getTask(db, id)).toBeUndefined();
  expect(of(db, id)).toEqual([]);
  expect(listChangeSets(db)).toHaveLength(changes);
  restoreSnapshot(db, snap, now);
  expect(takeSnapshot(db)).toEqual(snap);
});

test("finishing a task clears its open sessions; reopening plans it again", () => {
  const { db, id } = demo();
  setTaskDone(db, id, true, now);
  expect(getTask(db, id)?.done).toBe(true);
  expect(planned(db, id)).toBe(0);
  setTaskDone(db, id, false, now);
  expect(planned(db, id)).toBeGreaterThanOrEqual(corrected(getTask(db, id)!));
  keepsRules(db);
});

test("a finished session counts as progress and adds no extra work; taking it back restores the numbers", () => {
  const { db, id } = demo();
  const before = planned(db, id), s = of(db, id)[0], len = (s.end - s.start) / MIN;
  setSessionDone(db, s.id, true, now);
  expect(getTask(db, id)?.doneMin).toBe(len);
  expect(planned(db, id)).toBe(before - len);
  setSessionDone(db, s.id, true, now);   // a double tap must not count twice
  expect(getTask(db, id)?.doneMin).toBe(len);
  setSessionDone(db, s.id, false, now);
  expect(getTask(db, id)?.doneMin).toBe(0);
  expect(planned(db, id)).toBe(before);
  keepsRules(db);
});

test("taking back a session whose time is over plans that work somewhere else", () => {
  const { db, id } = demo();
  const before = planned(db, id), s = of(db, id)[0];
  setSessionDone(db, s.id, true, now);
  const later = s.end + MIN;
  setSessionDone(db, s.id, false, later);
  expect(of(db, id).some((x) => x.id === s.id)).toBe(false);
  expect(planned(db, id)).toBeGreaterThanOrEqual(before);
});

test("a new session count splits the task again, and a pinned session stays", () => {
  const { db, id } = demo();
  const last = of(db, id).at(-1)!;
  setSessionPinned(db, last.id, true);
  editTask(db, id, { sessions: 6 }, now);
  expect(of(db, id)).toContainEqual({ ...last, pinned: true });
  expect(of(db, id).filter(isActive)).toHaveLength(6);
  keepsRules(db);
  editTask(db, id, { sessions: null }, now);
  expect(getTask(db, id)?.sessions).toBeUndefined();
});

test("changing the first step changes nothing in the plan", () => {
  const { db, id } = demo();
  const before = listSessions(db);
  editTask(db, id, { firstStep: "  Write the headings " }, now);
  expect(getTask(db, id)?.firstStep).toBe("Write the headings");
  expect(listSessions(db)).toEqual(before);
});
