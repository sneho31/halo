import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { parseTask } from "../../ai/ruleParser";
import { getOverrides, getSettings, listSessions, listTasks, loadPlanInput, saveSettings } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected, fitOptions, isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { atMinutes, MIN, weekday } from "../../engine/time";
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

/** Work on weekdays, Friday is the rest day and every other day until Saturday is full. Then one more task due Saturday. */
const tue = atMinutes(new Date(2026, 11, 22).getTime(), 14 * 60);
const dueSat = ["Report one by saturday, 6 hours", "Report two by saturday, 6 hours", "Report three by saturday, 4 hours"];
const dueLater = ["Thesis one by next wednesday, 10 hours", "Thesis two by next wednesday, 10 hours", "Thesis three by next wednesday, 8 hours"];
const add = (db: HaloDb, text: string) => { const t = taskFromParsed(parseTask(text, tue), text, tue)!; return { id: t.id, r: addTask(db, t, tue) }; };
const ways = (db: HaloDb, id: string) => fitOptions(loadPlanInput(db, tue), listTasks(db).find((t) => t.id === id)!, short(db, id));
const friday = (db: HaloDb) => listSessions(db).filter((s) => weekday(s.start) === 5 && isActive(s)).reduce((a, s) => a + (s.end - s.start) / MIN, 0);
function full(fill: string[], last: string) {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const st = getSettings(db, tue);
  saveSettings(db, { ...st, profile: { ...st.profile, workDays: [1, 2, 3, 4, 5], restDays: [5], assumed: [] } }, tue);
  fill.forEach((f) => add(db, f));
  return { db, ...add(db, last) };
}

test.each([
  ["an hour or two", dueSat, "Essay by saturday, 2 hours", 0],
  ["more than a day's work: longer days come with it", dueSat, "Essay by saturday, 5 hours", 0],
  ["far too much: it says what is left", dueSat, "Essay by saturday, 14 hours", 600],
  ["an older task that is short doesn't take it first", [...dueSat, "Older by saturday, 5 hours"], "Essay by saturday, 1 hour", 0],
])("a full week always offers the rest day (%s)", (_name, fill, last, left) => {
  const { db, id } = full(fill, last);
  const others = listSessions(db).filter((s) => s.taskId !== id);
  const rest = ways(db, id).find((o) => o.id === "rest")!;
  expect(rest.left ?? 0).toBe(left);
  applyFit(db, id, rest, tue);
  expect(short(db, id)).toBe(left);
  expect(friday(db)).toBeGreaterThan(0);
  expect(friday(db)).toBeLessThanOrEqual(240);
  for (const s of others) expect(listSessions(db)).toContainEqual(s);
  expect(problems(loadPlanInput(db, tue), listSessions(db))).toEqual([]);
});

test("a rest day used once already is offered again, on top of what is there, up to a normal day", () => {
  const { db, id } = full(dueSat, "First by saturday, 2 hours");
  applyFit(db, id, ways(db, id).find((o) => o.id === "rest")!, tue);
  const before = friday(db), next = add(db, "Second by saturday, 2 hours").id;
  const rest = ways(db, next).find((o) => o.id === "rest")!;
  expect(rest.title).toMatch(/ more on Friday$/);
  applyFit(db, next, rest, tue);
  expect([short(db, id), short(db, next)]).toEqual([0, 0]);
  expect(friday(db)).toBeGreaterThan(before);
  expect(friday(db)).toBeLessThanOrEqual(240);
});

test("work due later can give way: nothing moves until it is chosen, and the rest day is offered next to it", () => {
  const { db, id, r } = full(dueLater, "Essay by saturday, 4 hours");
  expect([r.moved, r.unplaced > 0]).toEqual([[], true]);
  const opts = ways(db, id), room = opts.find((o) => o.id === "room")!;
  expect(opts.map((o) => o.id)).toContain("rest");
  expect(room.recommended).toBe(true);
  const time = (d: HaloDb) => listTasks(d).filter((t) => t.id !== id).map((t) => planned(d, t.id));
  const before = time(db);
  applyFit(db, id, room, tue);
  expect(short(db, id)).toBe(room.left ?? 0);
  expect(time(db)).toEqual(before);
  expect(friday(db)).toBe(0);
});

test("'Plan what fits' changes nothing", () => {
  const { db, t } = tight();
  const before = listSessions(db);
  expect(applyFit(db, t.id, { id: "risk", title: "", cost: "", acceptRisk: true }, now)).toBeNull();
  expect(listSessions(db)).toEqual(before);
});
