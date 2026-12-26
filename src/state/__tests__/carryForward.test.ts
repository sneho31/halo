import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { parseTask } from "../../ai/ruleParser";
import { getSettings, listSessions, loadPlanInput, savePlan, saveSettings } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, isActive, ownShort, ownTime } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { addDays, atMinutes, MIN, startOfDay } from "../../engine/time";
import { addTask, carryForward, taskFromParsed } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const mon = new Date(2026, 10, 30).getTime();
const at = (d: number, h: number, m = 0) => atMinutes(addDays(mon, d), h * 60 + m);

function week(owl = false) {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  if (owl) { const st = getSettings(db, mon); saveSettings(db, { ...st, profile: { ...st.profile, sleep: 150, wake: 690 } }, mon); }
  const text = "Client proposal by Friday, about 5 hours";
  const t = taskFromParsed(parseTask(text, at(0, 9)), text, at(0, 9))!;
  addTask(db, t, at(0, 9));   // planned on Monday morning
  return { db, t };
}
const mins = (db: HaloDb, id: string) => listSessions(db).filter((s) => s.taskId === id && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);

test("Tuesday morning: Monday's unmarked sessions move forward; the work left is planned again", () => {
  const { db, t } = week();
  const monday = listSessions(db).filter((s) => startOfDay(s.start) === mon);
  expect(monday.length).toBeGreaterThan(0);
  const tue = at(1, 8);
  expect(carryForward(db, tue)).toBe(monday.length);
  const after = listSessions(db);
  for (const s of monday) expect(after.find((x) => x.id === s.id)!.state).toBe("moved");
  expect(mins(db, t.id)).toBe(corrected(t));                          // nothing lost
  expect(after.filter((s) => s.movedFrom != null).map((s) => s.movedFrom).sort()).toEqual(monday.map((s) => s.start).sort());
  expect(problems(loadPlanInput(db, tue), after)).toEqual([]);
});

test("quiet and safe to run on every start: the second run finds nothing", () => {
  const { db } = week();
  carryForward(db, at(1, 8));
  const once = listSessions(db);
  expect(carryForward(db, at(1, 8))).toBe(0);
  expect(listSessions(db)).toEqual(once);
});

test("done work stays done; today's unmarked sessions wait for the evening check-in", () => {
  const { db } = week();
  const all = listSessions(db);
  const first = all.find((s) => startOfDay(s.start) === mon)!;
  savePlan(db, { sessions: all.map((s) => (s.id === first.id ? { ...s, state: "done" as const } : s)) }, at(0, 23));
  const late = all.filter((s) => startOfDay(s.start) === mon && s.id !== first.id);
  // still Monday evening: nothing moves yet
  expect(carryForward(db, at(0, 23, 50))).toBe(0);
  expect(carryForward(db, at(1, 8))).toBe(late.length);
  expect(listSessions(db).find((s) => s.id === first.id)!.state).toBe("done");
});

test("a late sleeper's day has not ended at 1:00", () => {
  const { db } = week(true);
  expect(carryForward(db, at(1, 1))).toBe(0);
  expect(carryForward(db, at(1, 12))).toBeGreaterThan(0);
});

test("a pinned session that was missed moves too, and is no longer pinned", () => {
  const { db } = week();
  const all = listSessions(db);
  const x = all.find((s) => startOfDay(s.start) === mon)!;
  savePlan(db, { sessions: all.map((s) => (s.id === x.id ? { ...s, pinned: true } : s)) }, at(0, 9));
  carryForward(db, at(1, 8));
  const moved = listSessions(db).find((s) => s.id === x.id)!;
  expect(moved.state).toBe("moved");
  expect(moved.pinned).toBeFalsy();
});

test("a full week: work due sooner takes the place of work due later, and nothing is lost that could fit", () => {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const { seedDemo } = require("../demo") as typeof import("../demo");
  const t1 = at(1, 18), t2 = at(2, 9);   // planned Tuesday evening, opened Wednesday morning
  seedDemo(db, t1);
  const { listTasks } = require("../../db/repo") as typeof import("../../db/repo");
  const bank = listTasks(db).find((t) => t.title === "Call the bank")!;      // due Wednesday
  const slides = listTasks(db).find((t) => t.title.startsWith("Slides"))!;  // due Thursday
  carryForward(db, t2);
  expect(mins(db, bank.id)).toBe(corrected(bank) - bank.doneMin);
  // its own hours always; its margin only where that costs no other task anything
  expect(mins(db, slides.id)).toBeGreaterThanOrEqual(ownTime(slides) - slides.doneMin);
  // only tasks due later than both may have lost time
  const lost = listTasks(db).filter((t) => !t.done && ownShort(t, listSessions(db)) > 0 && t.deadline > t2);   // a deadline already gone can't be planned for
  for (const t of lost) expect(t.deadline).toBeGreaterThan(slides.deadline);
  expect(listSessions(db).some((s) => s.taskId === bank.id && s.movedFrom != null)).toBe(true);
  // today's own unmarked sessions (this morning) wait for the evening check-in; the plan from now on keeps every rule
  expect(problems(loadPlanInput(db, t2), listSessions(db).filter((x) => x.end > t2))).toEqual([]);
});
