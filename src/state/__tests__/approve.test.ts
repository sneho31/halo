import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { getSettings, listCommitments, listSessions, loadPlanInput, saveSettings } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { atMinutes, dayKey } from "../../engine/time";
import { seedDemo } from "../demo";
import { addCommitment, approvePlan, keepSessions, newCommitmentId, undoOneMove } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const now = atMinutes(new Date(2026, 11, 1).getTime(), 9 * 60);
const wed = new Date(2026, 11, 2).getTime();

/** Work from 9:00 to 17:00, then a whole free Wednesday evening becomes busy: several sessions have to move. */
function busyEvening(allow?: Parameters<typeof addCommitment>[3]) {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const st = getSettings(db, now);
  saveSettings(db, { ...st, profile: { ...st.profile, workDays: [1, 2, 3, 4, 5] } }, now);
  seedDemo(db, now);
  const before = listSessions(db);
  const r = addCommitment(db, { id: newCommitmentId(), title: "Family dinner", days: [], date: dayKey(wed), start: 17 * 60, end: 23 * 60 }, now, allow);
  return { db, before, r };
}

test("A big change: the fixed time is saved, but no session moves until the user says so", () => {
  const { db, before, r } = busyEvening(() => false);
  expect(r.moved.length).toBeGreaterThan(0);
  expect(r.pending).toBeDefined();
  expect(listCommitments(db).some((c) => c.title === "Family dinner")).toBe(true);
  expect(listSessions(db)).toEqual(before);
  // Apply: the plan the user saw is the plan that is saved, and it keeps every rule
  approvePlan(db, r.pending!, "Family dinner was added", r.moved, now);
  expect(listSessions(db).filter(isActive).map((s) => s.id).sort()).toEqual(r.pending!.filter(isActive).map((s) => s.id).sort());
  expect(problems(loadPlanInput(db, now), listSessions(db).filter((s) => s.end > now))).toEqual([]);
});

test("A small change: applied at once, and the same moves are reported", () => {
  const { db, r } = busyEvening(() => true);
  expect(r.pending).toBeUndefined();
  for (const m of r.moved) expect(listSessions(db).some((s) => s.id === m.oldId && isActive(s))).toBe(false);
});

test("Keep old plan pins the sessions where they were; Undo one puts one back, pinned", () => {
  const ask = busyEvening(() => false);
  keepSessions(ask.db, ask.r.moved.map((m) => m.oldId), now);
  for (const m of ask.r.moved) expect(listSessions(ask.db).find((s) => s.id === m.oldId)!.pinned).toBe(true);
  const auto = busyEvening(() => true);
  const m = auto.r.moved[0];
  undoOneMove(auto.db, m, auto.before.find((s) => s.id === m.oldId)!, now);
  const back = listSessions(auto.db).find((s) => s.id === m.oldId)!;
  expect([back.state, back.pinned, back.start]).toEqual(["planned", true, m.from]);
  if (m.newId) expect(listSessions(auto.db).some((s) => s.id === m.newId)).toBe(false);
});
