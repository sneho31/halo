import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { listSessions, loadPlanInput } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { isActive, moveSlots, planAll } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { addDays, atMinutes } from "../../engine/time";
import { seedDemo } from "../demo";
import { moveSession, moveSessionTo } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const mon = new Date(2026, 10, 30).getTime();
const now = atMinutes(addDays(mon, 1), 8 * 60);

function busy() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  seedDemo(db, now);
  return db;
}
const firstLater = (db: HaloDb) => listSessions(db).filter((x) => x.state === "planned" && x.start > now + 2 * 3600_000).sort((a, b) => a.start - b.start)[0];

test("HALO's move: the old time is given up, the work lands somewhere else, every rule holds", () => {
  const db = busy();
  const s = firstLater(db);
  const next = moveSession(db, s.id, now);
  const after = listSessions(db);
  expect(after.find((x) => x.id === s.id)!.state).toBe("moved");
  expect(next).toBeTruthy();
  expect(next!.start === s.start && next!.end === s.end).toBe(false);
  expect(next!.movedFrom).toBe(s.start);
  expect(problems(loadPlanInput(db, now), after.filter((x) => x.end > now))).toEqual([]);
});

test("a picked time: the session goes exactly there and is pinned; a re-plan keeps it", () => {
  const db = busy();
  const s = firstLater(db);
  const slot = moveSlots(loadPlanInput(db, now), s.id).flatMap((d) => d.slots).find((sl) => !sl.over)!;
  moveSessionTo(db, s.id, slot.start, now);
  const moved = listSessions(db).find((x) => x.id === s.id)!;
  expect([moved.start, moved.end - moved.start, moved.pinned, moved.movedFrom]).toEqual([slot.start, s.end - s.start, true, s.start]);
  const again = planAll(loadPlanInput(db, now), { keepExisting: false });
  expect(again.sessions.some((x) => x.id === s.id && x.start === slot.start && isActive(x))).toBe(true);
  expect(problems(loadPlanInput(db, now), listSessions(db).filter((x) => x.end > now))).toEqual([]);
});

test("moving twice keeps where the work was first planned", () => {
  const db = busy();
  const s = firstLater(db);
  const slots = moveSlots(loadPlanInput(db, now), s.id).flatMap((d) => d.slots).filter((sl) => !sl.over);
  moveSessionTo(db, s.id, slots[0].start, now);
  const s2 = moveSlots(loadPlanInput(db, now), s.id).flatMap((d) => d.slots).filter((sl) => !sl.over).find((sl) => sl.start !== slots[0].start)!;
  moveSessionTo(db, s.id, s2.start, now);
  expect(listSessions(db).find((x) => x.id === s.id)!.movedFrom).toBe(s.start);
});
