import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { parseTask } from "../../ai/ruleParser";
import { listSessions, listTasks, loadPlanInput } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { addDays, atMinutes, MIN, startOfDay } from "../../engine/time";
import { checkChange, checkInCards, checkInDue, planAs } from "../checkin";
import { addTask, carryForward, checkIn, taskFromParsed, toCheck } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const mon = new Date(2026, 10, 30).getTime();
const at = (d: number, h: number, m = 0) => atMinutes(addDays(mon, d), h * 60 + m);

function day() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const text = "Client proposal by Friday, about 5 hours";
  const t = taskFromParsed(parseTask(text, at(0, 7)), text, at(0, 7))!;
  addTask(db, t, at(0, 7));
  return { db, t };
}
const left = (db: HaloDb, id: string) => listSessions(db).filter((s) => s.taskId === id && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
const evening = at(0, 22);

test("it asks about today's sessions that have begun, in order", () => {
  const { db } = day();
  const list = toCheck(loadPlanInput(db, evening), evening);
  expect(list.length).toBeGreaterThan(0);
  for (const s of list) expect(startOfDay(s.start)).toBe(mon);
  expect(list.map((s) => s.start)).toEqual([...list.map((s) => s.start)].sort((a, b) => a - b));
});

const owedLater = (db: HaloDb, id: string) => listSessions(db).filter((x) => x.taskId === id && isActive(x) && x.start >= at(1, 0)).reduce((m, x) => m + (x.end - x.start) / MIN, 0);

test("one card per task: which sessions, and where the plan expected the task to be tonight", () => {
  const { db, t } = day();
  const [k] = checkInCards(loadPlanInput(db, evening), evening);
  expect(k.task.id).toBe(t.id);
  expect([k.from, k.to]).toEqual([1, k.sessions.length]);
  expect(k.of).toBeGreaterThan(k.sessions.length);
  expect(k.before).toBe(0);
  expect(k.expected).toBe(Math.round(((k.planned / k.total) * 100) / 5) * 5);
  expect(checkChange(k, k.expected)).toBe(Math.round((k.total - Math.round((k.total * k.expected) / 100) - k.later) / 15) * 15);
});

test("as planned: today's sessions are done; the rest of the plan stays about the same", () => {
  const { db, t } = day();
  const [k] = checkInCards(loadPlanInput(db, evening), evening);
  checkIn(db, evening, { [t.id]: k.expected });
  for (const s of k.sessions) expect(["done", "part"]).toContain(listSessions(db).find((x) => x.id === s.id)!.state);
  const task = listTasks(db).find((x) => x.id === t.id)!;
  expect(task.doneMin).toBe(Math.round((k.total * k.expected) / 100));
  expect(owedLater(db, t.id)).toBe(corrected(task) - task.doneMin);
  expect(problems(loadPlanInput(db, evening), listSessions(db).filter((x) => x.end > evening))).toEqual([]);
});

test("behind: more time is planned later, never tonight; ahead: less", () => {
  const behind = day();
  const [k] = checkInCards(loadPlanInput(behind.db, evening), evening);
  checkIn(behind.db, evening, { [behind.t.id]: 0 });
  expect(owedLater(behind.db, behind.t.id)).toBeGreaterThan(k.later);
  expect(listSessions(behind.db).some((x) => isActive(x) && x.start >= evening && x.start < at(1, 0))).toBe(false);
  expect(listSessions(behind.db).some((x) => x.movedFrom === k.sessions[0].start)).toBe(true);
  const ahead = day();
  checkIn(ahead.db, evening, { [ahead.t.id]: Math.min(95, k.expected + 30) });
  expect(owedLater(ahead.db, ahead.t.id)).toBeLessThan(k.later);
});

test("the last stretch: 75–95 % is planned as if 10 points lower; below and at 100 % it is taken as said", () => {
  expect([planAs(50), planAs(75), planAs(85), planAs(95), planAs(100)]).toEqual([50, 65, 75, 85, 100]);
  const { db, t } = day();
  const [k] = checkInCards(loadPlanInput(db, evening), evening);
  checkIn(db, evening, { [t.id]: 85 });
  const task = listTasks(db).find((x) => x.id === t.id)!;
  expect(task.doneMin).toBe(Math.round((k.total * 75) / 100));
  // the planner works in 15-min steps
  expect(Math.abs(owedLater(db, t.id) - (corrected(task) - task.doneMin))).toBeLessThan(15);
});

test("100%: the task is finished and its later sessions go away", () => {
  const { db, t } = day();
  checkIn(db, evening, { [t.id]: 100 });
  expect(listTasks(db).find((x) => x.id === t.id)!.done).toBe(true);
  expect(owedLater(db, t.id)).toBe(0);
});

test("unanswered sessions wait and move forward next morning", () => {
  const { db, t } = day();
  const list = toCheck(loadPlanInput(db, evening), evening);
  checkIn(db, evening, {});
  expect(carryForward(db, at(1, 8))).toBe(list.length);
  expect(left(db, t.id)).toBe(corrected(listTasks(db)[0]) - listTasks(db)[0].doneMin);
});

test("the card shows from 90 minutes before the check-in time, once a day", () => {
  const { db } = day();
  const ask = 21 * 60 + 30;
  expect(checkInDue(loadPlanInput(db, at(0, 19)), at(0, 19), ask, null)).toBe(false);
  expect(checkInDue(loadPlanInput(db, at(0, 20)), at(0, 20), ask, null)).toBe(true);
  expect(checkInDue(loadPlanInput(db, at(0, 20)), at(0, 20), ask, "2026-11-30")).toBe(false);
});
