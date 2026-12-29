/* What goes into a backup, what a broken one does, and that restoring gives the same plan back. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import { getMeta, listCommitments, listSessions, listTasks, loadPlanInput, saveSettings, getSettings, setCal, setCalEvents, setMeta, setMine } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { problems } from "../../engine/testing/invariants";
import { seedDemo } from "../../state/demo";
import { NO_CALENDAR } from "../../calendar/types";
import { applyBackup, checkBackup, isBlank, sumOf, takeBackup, type Snapshot } from "../snapshot";

const now = new Date(2026, 11, 1, 12).getTime();
let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const fresh = () => { const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb; migrate(db); return db; };
const full = () => {
  const db = fresh();
  seedDemo(db, now);
  const s = getSettings(db, now);
  saveSettings(db, { ...s, profile: { ...s.profile, workDays: [1, 2], sleep: 30, assumed: [] } }, now);
  setMeta(db, "theme", "teal"); setMeta(db, "clock", "24h"); setMeta(db, "checkinAt", "1200");
  setMine(db, [{ id: "r1", title: "Call the bank", at: now + 3_600_000, lead: 0 } as never]);
  return db;
};
/** as it comes back from Drive */
const sent = (db: HaloDb) => JSON.parse(JSON.stringify(takeBackup(db, now))) as Snapshot;
const state = (db: HaloDb) => ({ t: listTasks(db), s: listSessions(db), c: listCommitments(db), p: getSettings(db, now), clock: getMeta(db, "clock"), at: getMeta(db, "checkinAt"), mine: getMeta(db, "mine") });

test("a new phone gets exactly the same plan and settings", () => {
  const old = full(), phone = fresh();
  applyBackup(phone, checkBackup(sent(old)));
  expect(listTasks(phone).length).toBeGreaterThan(5);
  expect(state(phone)).toEqual(state(old));
  expect(problems(loadPlanInput(phone, now), listSessions(phone))).toEqual(problems(loadPlanInput(old, now), listSessions(old)));
  expect(sumOf(sent(phone))).toBe(sumOf(sent(old)));
});

test("restoring replaces what was there and keeps what belongs to the phone", () => {
  const old = full(), phone = full();
  setMeta(phone, "backup", "{\"device\":\"me\"}"); setMeta(phone, "calendar", "{\"connected\":true}"); setMeta(phone, "focusRun", "{}"); setMeta(phone, "theme", "x");
  const snap = sent(old);
  snap.tables.sessions = []; snap.tables.tasks = snap.tables.tasks.slice(0, 1);
  applyBackup(phone, checkBackup(snap));
  expect(listTasks(phone)).toHaveLength(1);
  expect(listSessions(phone)).toHaveLength(0);
  expect(getMeta(phone, "backup")).toBe("{\"device\":\"me\"}");
  expect(getMeta(phone, "calendar")).toBe("{\"connected\":true}");
  expect(getMeta(phone, "focusRun")).toBeUndefined();
  expect(getMeta(phone, "theme")).toBe("teal");
});

test("calendar events, the account and the demo clock never go into a backup", () => {
  const db = full();
  setCal(db, { ...NO_CALENDAR, connected: true, account: "someone@example.com" });
  setCalEvents(db, [{ id: "e", calId: "c", title: "Secret meeting", start: now, end: now + 1 }]);
  setMeta(db, "clockOffset", "5000");
  const text = JSON.stringify(takeBackup(db, now));
  for (const word of ["Secret meeting", "someone@example.com", "clockOffset"]) expect(text).not.toContain(word);
  expect(takeBackup(db, now).calendar).toBe(true);
});

test("a backup from an older HALO gets the defaults of columns it didn't know", () => {
  const snap = sent(full());
  snap.schema = 1;
  for (const t of snap.tables.tasks) { delete t.openEnded; delete t.marginMin; delete t.learnedFactor; }
  const phone = fresh();
  applyBackup(phone, checkBackup(snap));
  expect(listTasks(phone).length).toBe(snap.tables.tasks.length);
});

test("a newer or damaged backup is refused before anything changes", () => {
  const good = sent(full());
  const code = (x: unknown) => { try { checkBackup(x); return "ok"; } catch (e) { return (e as { code: string }).code; } };
  expect(code(good)).toBe("ok");
  expect(code({ ...good, schema: 99 })).toBe("newer");
  expect(code({ ...good, format: 2 })).toBe("newer");
  for (const bad of [null, "x", [], {}, { ...good, app: "other" }, { ...good, tables: {} }, { ...good, meta: { a: 1 } },
    { ...good, tables: { ...good.tables, profile: [] } }, { ...good, tables: { ...good.tables, tasks: [{ id: "a" }] } },
    { ...good, tables: { ...good.tables, sessions: [{ ...good.tables.sessions[0], startAt: "soon" }] } }]) expect(code(bad)).toBe("broken");
});

test("when it fails half-way, the phone keeps what it had", () => {
  const phone = full(), before = state(phone), snap = sent(full());
  snap.tables.sessions = [{ ...snap.tables.sessions[0], taskId: "nobody" }];   // a session without its task
  expect(() => applyBackup(phone, checkBackup(snap))).toThrow();
  expect(state(phone)).toEqual(before);
});

test("a phone nobody used yet is blank", () => {
  expect(isBlank(fresh())).toBe(true);
  expect(isBlank(full())).toBe(false);
});
