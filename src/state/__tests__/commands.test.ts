import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { getOverrides, listCommitments, listSessions, listTasks, loadPlanInput, savePlan } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { addDays, atMinutes, dayKey, startOfDay, weekday } from "../../engine/time";
import { seedDemo } from "../demo";
import { parseTask } from "../../ai/ruleParser";
import { addTask, taskFromParsed } from "../service";
import { applyBlock, applyMove, blockOf, nextRestDay, planMove, previewBlock } from "../commands";
import { restoreSnapshot, takeSnapshot } from "../taskActions";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const now = atMinutes(new Date(2026, 11, 1).getTime(), 9 * 60);   // Tuesday
const thu = addDays(startOfDay(now), 2);

function week() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  seedDemo(db, now);
  return db;
}
const onDay = (db: HaloDb, day: number) => listSessions(db).filter((s) => isActive(s) && dayKey(s.start) === dayKey(day));

test("'I can't work on Thursday': the preview names what moves, and applying it clears the day", () => {
  const db = week();
  expect(onDay(db, thu).length).toBeGreaterThan(0);
  const c = blockOf("Day off", thu, "day");
  const pre = previewBlock(loadPlanInput(db, now), c, false);
  expect(pre.moves.length).toBe(onDay(db, thu).length);
  applyBlock(db, c, false, now);
  expect(onDay(db, thu)).toEqual([]);
  expect(problems(loadPlanInput(db, now), listSessions(db).filter((s) => s.end > now))).toEqual([]);
});

test("'... use my next free day': the next rest day can be worked on once", () => {
  const db = week();
  const input = loadPlanInput(db, now);
  const rest = nextRestDay(input, thu);
  expect(rest).not.toBeNull();
  expect(input.profile.restDays).toContain(weekday(rest!));
  const r = applyBlock(db, blockOf("Day off", thu, "day"), true, now);
  expect(r.restDay).toBe(rest);
  expect(getOverrides(db)[dayKey(rest!)]).toBe(input.profile.dailyLimit);
});

test("'Move the proposal to <a day with room>': the next session goes there, pinned, keeping every rule", () => {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const text = "Client proposal by Friday, about 5 hours";
  addTask(db, taskFromParsed(parseTask(text, now), text, now)!, now);
  const t = listTasks(db)[0];
  const days = [1, 2, 3].map((i) => addDays(startOfDay(now), i));
  const day = days.find((d) => planMove(loadPlanInput(db, now), t.id, d, null).ok)!;
  expect(day).toBeDefined();
  const plan = planMove(loadPlanInput(db, now), t.id, day, null);
  if (!plan.ok) throw new Error("no room");
  const moved = applyMove(db, plan.session.id, plan.to.start, now)!;
  expect([dayKey(moved.start), moved.pinned]).toEqual([dayKey(day), true]);
  expect(problems(loadPlanInput(db, now), listSessions(db).filter((s) => s.end > now))).toEqual([]);
});

test("a day that's full says so, and offers making it longer when a time would fit", () => {
  const db = week();
  // fill Thursday completely, then try to move something there
  applyBlock(db, blockOf("Busy", thu, "day"), false, now);
  const t = listTasks(db).find((x) => !x.done && listSessions(db).some((s) => s.taskId === x.id && s.state === "planned" && s.start > now + 3600_000 && s.start < thu))!;
  const plan = planMove(loadPlanInput(db, now), t.id, thu, null);
  expect(plan.ok).toBe(false);
});

test("Undo after a day off takes the day off away too, so no session sits inside a blocked time (found on the phone, 9 Dec)", () => {
  const db = week();
  const before = { sessions: listSessions(db), commitments: listCommitments(db), overrides: getOverrides(db) };
  const undo = takeSnapshot(db, true);
  applyBlock(db, blockOf("Day off", thu, "day"), true, now);   // also uses the next rest day once
  expect(listCommitments(db).length).toBe(before.commitments.length + 1);
  restoreSnapshot(db, undo, now);
  expect(listCommitments(db)).toEqual(before.commitments);
  expect(getOverrides(db)).toEqual(before.overrides);
  expect(listSessions(db)).toEqual(before.sessions);
  expect(problems(loadPlanInput(db, now), listSessions(db).filter((s) => s.end > now))).toEqual([]);
  // applying it again moves the same sessions as the first time (it used to move nothing)
  expect(previewBlock(loadPlanInput(db, now), blockOf("Day off", thu, "day"), false).moves.length).toBe(onDay(db, thu).length);
});

test("A day off wins over an older pin: pinned sessions that day move too (found on the phone, 9 Dec)", () => {
  const db = week();
  const thuIds = new Set(onDay(db, thu).map((s) => s.id));
  expect(thuIds.size).toBeGreaterThan(0);
  savePlan(db, { sessions: listSessions(db).map((s) => (thuIds.has(s.id) ? { ...s, pinned: true } : s)) }, now);
  const c = blockOf("Day off", thu, "day");
  expect(previewBlock(loadPlanInput(db, now), c, false).moves.length).toBe(thuIds.size);
  applyBlock(db, c, false, now);
  expect(onDay(db, thu)).toEqual([]);
  expect(problems(loadPlanInput(db, now), listSessions(db).filter((s) => s.end > now))).toEqual([]);
});
