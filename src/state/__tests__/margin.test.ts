/* A smaller margin, saved: chosen when a task doesn't fit, changed on the task's page, and taken back. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import { getTask, listSessions, listTasks, loadPlanInput } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, fitOptions, isActive, ownShort } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { atMinutes, MIN } from "../../engine/time";
import { taskStatus } from "../../ui/TaskCard";
import { seedLines } from "../demo";
import { applyFit } from "../service";
import { editTask, restoreSnapshot, takeSnapshot } from "../taskActions";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const now = atMinutes(new Date(2026, 11, 22).getTime(), 14 * 60);   // Tue 22 Dec 2026, 14:00

/** Slides (3 h) first, then a 6 h report, both due Thursday: with its margin the report needs more than there is. */
function week() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  seedLines(db, now, ["Slides for the design review by Thursday, 3 hours", "Finish report by Thursday, 6 hours"]);
  const id = listTasks(db).find((t) => t.title === "Finish report")!.id;
  return { db, id, task: () => getTask(db, id)! };
}
const planned = (db: HaloDb, id: string) => listSessions(db).filter((s) => s.taskId === id && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
const short = (db: HaloDb, id: string) => corrected(getTask(db, id)!) - planned(db, id);
const keepsRules = (db: HaloDb) => expect(problems(loadPlanInput(db, now), listSessions(db))).toEqual([]);
const ways = (db: HaloDb, id: string) => fitOptions(loadPlanInput(db, now), getTask(db, id)!, short(db, id));

test("only the margin is too long: the task is not at risk, and trimming it moves nothing", () => {
  const { db, id, task } = week();
  expect(short(db, id)).toBeGreaterThan(0);
  expect(taskStatus(task(), listSessions(db))).toBe("ontrack");
  const before = listSessions(db), [trim] = ways(db, id);
  expect([trim.id, trim.recommended]).toEqual(["trim", true]);
  applyFit(db, id, trim, now);
  expect(task().margin).toBe(trim.margin);
  expect(listSessions(db)).toEqual(before);
  expect(short(db, id)).toBe(0);
});

test("leaving the margin out keeps exactly the user's own hours", () => {
  const { db, id, task } = week();
  applyFit(db, id, ways(db, id).find((o) => o.id === "bare")!, now);
  expect(task().margin).toBe(0);
  expect(planned(db, id)).toBe(task().estimate);
  expect(ownShort(task(), listSessions(db))).toBe(0);
  keepsRules(db);
});

test("on the task's page: less margin frees time, the usual one comes back, and undo restores both", () => {
  const { db, id, task } = week();
  const snap = takeSnapshot(db), usual = planned(db, id);
  editTask(db, id, { margin: 0 }, now);
  expect([task().margin, planned(db, id)]).toEqual([0, task().estimate]);
  keepsRules(db);
  editTask(db, id, { margin: null }, now);
  expect(task().margin).toBeUndefined();
  expect(planned(db, id)).toBeGreaterThanOrEqual(usual);
  keepsRules(db);
  editTask(db, id, { margin: 60 }, now);
  restoreSnapshot(db, snap, now);
  expect(takeSnapshot(db)).toEqual(snap);
});

test("a new length gets the usual margin again; a new name or day keeps the one chosen", () => {
  const { db, id, task } = week();
  editTask(db, id, { margin: 60 }, now);
  editTask(db, id, { title: "Report" }, now);
  editTask(db, id, { deadline: atMinutes(new Date(2026, 11, 26).getTime(), 1439) }, now);
  expect(task().margin).toBe(60);
  editTask(db, id, { estimate: 240 }, now);
  expect(task().margin).toBeUndefined();
});
