import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { parseTask } from "../../ai/ruleParser";
import { getOverrides, listSessions, listTasks, loadPlanInput } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, fitOptions, isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { atMinutes, MIN } from "../../engine/time";
import { seedDemo } from "../demo";
import { addTask, applyFit, taskFromParsed } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const now = atMinutes(new Date(2026, 11, 1).getTime(), 9 * 60);

/** A busy week, then a big task due soon that can't fit. */
function tight() {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  seedDemo(db, now);
  const text = "Write the grant report by thursday, 12 hours";
  const t = taskFromParsed(parseTask(text, now), text, now)!;
  addTask(db, t, now);
  return { db, t };
}
const planned = (db: HaloDb, id: string) => listSessions(db).filter((s) => s.taskId === id && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
const short = (db: HaloDb, id: string) => { const t = listTasks(db).find((x) => x.id === id)!; return corrected(t) - t.doneMin - planned(db, id); };

test("every option offered really makes the task fit, and keeps every rule", () => {
  const base = tight();
  const s0 = short(base.db, base.t.id);
  expect(s0).toBeGreaterThan(0);
  const opts = fitOptions(loadPlanInput(base.db, now), listTasks(base.db).find((x) => x.id === base.t.id)!, s0);
  expect(opts.length).toBeGreaterThan(1);
  for (const o of opts.filter((x) => !x.acceptRisk && !x.startNow)) {
    const { db, t } = tight();
    applyFit(db, t.id, o, now);
    expect([o.id, short(db, t.id)]).toEqual([o.id, 0]);
    expect(problems(loadPlanInput(db, now), listSessions(db).filter((x) => x.end > now))).toEqual([]);
    if (o.overrides) expect(getOverrides(db)).toMatchObject(o.overrides);
  }
});

test("'Plan what fits' changes nothing", () => {
  const { db, t } = tight();
  const before = listSessions(db);
  expect(applyFit(db, t.id, { id: "risk", title: "", cost: "", acceptRisk: true }, now)).toBeNull();
  expect(listSessions(db)).toEqual(before);
});
