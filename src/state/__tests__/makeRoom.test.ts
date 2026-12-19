import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { parseTask } from "../../ai/ruleParser";
import { getSettings, listChangeSets, listSessions, loadPlanInput, savePlan, saveSettings, type Boldness } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { MIN } from "../../engine/time";
import type { Session } from "../../engine/types";
import { addTask, makeRoomFor, taskFromParsed } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const now = new Date(2026, 11, 1, 20, 40).getTime();   // Tue 1 Dec 2026, 20:40

/** The case found in the browser: waking at 9, a proposal due Friday fills all of Wednesday. */
function setup(boldness: Boldness, pin = false) {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const st = getSettings(db, now);
  saveSettings(db, { ...st, boldness, profile: { ...st.profile, wake: 9 * 60, chronotype: "evening" } }, now);
  const add = (text: string) => { const t = taskFromParsed(parseTask(text, now), text, now)!; return { t, r: addTask(db, t, now) }; };
  const first = add("Client proposal by Friday, about 5 hours");
  expect(first.r.unplaced).toBe(0);
  if (pin) savePlan(db, { sessions: listSessions(db).map((s) => ({ ...s, pinned: true })) }, now);
  const before = listSessions(db);
  return { db, before, proposal: first.t, call: add("Call the bank tomorrow, 20 minutes") };
}
const planned = (list: Session[], id: string) => list.filter((s) => s.taskId === id && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);

test("a task due later makes room for one due sooner, and loses no time", () => {
  const { db, before, proposal, call } = setup("balanced");
  const after = listSessions(db);
  expect(call.r.unplaced).toBe(0);
  expect(planned(after, call.t.id)).toBe(corrected(call.t));
  expect(planned(after, proposal.id)).toBe(planned(before, proposal.id));
  expect(call.r.moved).toHaveLength(1);   // as few as possible
  expect(listChangeSets(db)).toHaveLength(1);
  expect(problems(loadPlanInput(db, now), after)).toEqual([]);
  savePlan(db, { sessions: call.r.undo! }, now);   // Undo
  expect(listSessions(db)).toEqual(before);
});

test("pinned sessions never give way", () => {
  const { db, before, call } = setup("auto", true);
  expect(call.r.unplaced).toBeGreaterThan(0);
  expect(listSessions(db)).toEqual(before);
});

test("\"Asks before moving anything\" only offers; nothing moves until the user says so", () => {
  const { db, before, call } = setup("ask");
  expect(call.r.offer!.length).toBeGreaterThan(0);
  expect(call.r.unplaced).toBeGreaterThan(0);
  expect(listSessions(db)).toEqual(before);
  expect(listChangeSets(db)).toHaveLength(0);
  expect(makeRoomFor(db, call.t.id, now)!.unplaced).toBe(0);
});
