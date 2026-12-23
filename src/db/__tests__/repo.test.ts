import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { diffPlans, isActive, planAll } from "../../engine/planner";
import type { Task } from "../../engine/types";
import { migrate, SCHEMA_VERSION } from "../migrations";
import {
  DEFAULT_PROFILE, deleteCommitment, deleteTask, getMeta, getSettings, getTask, listChangeSets, listCommitments,
  listSessions, listTasks, loadPlanInput, newId, pruneChangeSets, recordChangeSet, saveCommitment, savePlan,
  saveSettings, saveTask, setMeta,
} from "../repo";
import * as schema from "../schema";
import type { HaloDb } from "../types";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });

/** A fresh in-memory database with the real migrations applied. */
function freshDb(): HaloDb {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  return db;
}

const now = new Date(2026, 10, 30, 19, 20).getTime(); // Mon 30 Nov 2026, 19:20
const task = (o: Partial<Task> = {}): Task => ({
  id: newId(), title: "Client proposal", source: "Client proposal by Friday, about 5 hours",
  deadline: new Date(2026, 11, 4, 23, 59).getTime(), estimate: 300, effortSource: "words",
  type: "focus", createdAt: now, doneMin: 0, ...o,
});

describe("migrations", () => {
  test("create every table and record the schema version", () => {
    const db = freshDb();
    const names = db.all<{ name: string }>(sql.raw("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["app_meta", "change_items", "change_sets", "commitments", "profile", "sessions", "tasks"]));
    expect(db.get<{ user_version: number }>(sql.raw("PRAGMA user_version"))?.user_version).toBe(SCHEMA_VERSION);
  });

  test("running them again changes nothing and keeps data", () => {
    const db = freshDb();
    saveTask(db, task({ id: "t1" }), now);
    expect(migrate(db)).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION });
    expect(getTask(db, "t1")?.title).toBe("Client proposal");
  });

  test("a database from before margins could be trimmed keeps its tasks, with HALO's usual margin", () => {
    const db = freshDb();
    const t = task({ id: "t1", doneMin: 30, firstStep: "Write the headings" });
    saveTask(db, t, now);
    db.run(sql.raw("ALTER TABLE tasks DROP COLUMN margin_min"));   // back to schema 3
    db.run(sql.raw("PRAGMA user_version = 3"));
    expect(migrate(db)).toEqual({ from: 3, to: SCHEMA_VERSION });
    expect(getTask(db, "t1")).toEqual(t);
    saveTask(db, { ...t, margin: 0 }, now);
    expect(getTask(db, "t1")?.margin).toBe(0);   // "no margin" is not the same as "the usual one"
  });

  test("an app older than its database refuses to touch it", () => {
    const db = freshDb();
    db.run(sql.raw(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`));
    expect(() => migrate(db)).toThrow(/newer/);
  });
});

describe("profile", () => {
  test("first read creates the defaults, marked as assumed", () => {
    const s = getSettings(freshDb(), now);
    expect(s.profile).toEqual(DEFAULT_PROFILE);
    expect(s.profile.assumed.length).toBeGreaterThan(0);
    expect(s).toMatchObject({ voice: "chatty" });
  });

  test("saved answers come back the same", () => {
    const db = freshDb();
    const profile = { ...DEFAULT_PROFILE, wake: 6 * 60, chronotype: "evening" as const, restDays: [5], assumed: ["dailyLimit"] };
    saveSettings(db, { profile, voice: "quiet" }, now);
    expect(getSettings(db, now)).toEqual({ profile, voice: "quiet" });
  });
});

describe("fixed commitments", () => {
  test("weekly and one-off commitments round-trip, and can be deleted", () => {
    const db = freshDb();
    saveCommitment(db, { id: "gym", title: "Gym", days: [2], start: 1080, end: 1140 }, now);
    saveCommitment(db, { id: "meet", title: "Team meeting", days: [], date: "2026-12-03", start: 900, end: 960 }, now);
    expect(listCommitments(db)).toEqual([
      { id: "meet", title: "Team meeting", days: [], date: "2026-12-03", start: 900, end: 960 },
      { id: "gym", title: "Gym", days: [2], start: 1080, end: 1140 },
    ]);
    deleteCommitment(db, "gym");
    expect(listCommitments(db).map((c) => c.id)).toEqual(["meet"]);
  });
});

describe("tasks", () => {
  test("every field round-trips, including the optional ones", () => {
    const db = freshDb();
    const t = task({ urgent: true, firstStep: "Write the headings", sessions: 3, doneMin: 45, margin: 60 });
    saveTask(db, t, now);
    expect(getTask(db, t.id)).toEqual(t);
  });

  test("saving again updates instead of duplicating", () => {
    const db = freshDb();
    const t = task();
    saveTask(db, t, now);
    saveTask(db, { ...t, title: "Client proposal v2", done: true }, now + 1000);
    expect(listTasks(db)).toEqual([{ ...t, title: "Client proposal v2", done: true }]);
  });

  test("deleting a task deletes its sessions too", () => {
    const db = freshDb();
    const t = task();
    const r = planAll({ ...loadPlanInput(db, now), tasks: [t] }, { keepExisting: true });
    savePlan(db, { tasks: [t], sessions: r.sessions }, now);
    expect(listSessions(db).length).toBeGreaterThan(0);
    deleteTask(db, t.id);
    expect(listSessions(db)).toEqual([]);
  });
});

describe("plans", () => {
  test("a plan saved and read back is identical", () => {
    const db = freshDb();
    const t = task();
    const r = planAll({ ...loadPlanInput(db, now), tasks: [t] }, { keepExisting: true });
    savePlan(db, { tasks: [t], sessions: r.sessions }, now);
    expect(listSessions(db)).toEqual(r.sessions.filter(isActive).sort((a, b) => a.start - b.start));
  });

  test("re-planning from the saved data moves nothing", () => {
    const db = freshDb();
    const t = task();
    const first = planAll({ ...loadPlanInput(db, now), tasks: [t] }, { keepExisting: true });
    savePlan(db, { tasks: [t], sessions: first.sessions }, now);
    const input = loadPlanInput(db, now);
    const again = planAll(input, { keepExisting: true });
    expect(diffPlans(input.sessions, again.sessions, input.tasks, now)).toEqual([]);
  });

  test("a failed save changes nothing (one transaction)", () => {
    const db = freshDb();
    const t = task();
    const r = planAll({ ...loadPlanInput(db, now), tasks: [t] }, { keepExisting: true });
    savePlan(db, { tasks: [t], sessions: r.sessions }, now);
    const before = listSessions(db);
    const broken = [{ ...before[0], id: "x", taskId: "no-such-task" }];   // breaks the foreign key
    expect(() => savePlan(db, { sessions: broken }, now)).toThrow();
    expect(listSessions(db)).toEqual(before);
  });
});

describe("change sets", () => {
  const move = { taskId: "t1", title: "Client proposal", oldId: "s1", from: now + 3_600_000, fromEnd: now + 7_200_000, to: now + 90_000_000, toEnd: now + 93_600_000, why: "Thursday evening is now busy." };

  test("record and list a change with its moves", () => {
    const db = freshDb();
    saveTask(db, task({ id: "t1" }), now);
    const id = recordChangeSet(db, "Meeting added", true, [move], now);
    expect(listChangeSets(db)).toEqual([{ id, trigger: "Meeting added", applied: true, createdAt: now, moves: [move] }]);
  });

  test("changes older than 7 days are removed with their items", () => {
    const db = freshDb();
    recordChangeSet(db, "Old", true, [move], now - 8 * 24 * 3_600_000);
    recordChangeSet(db, "New", true, [move], now);
    expect(pruneChangeSets(db, now)).toBe(1);
    expect(listChangeSets(db).map((c) => c.trigger)).toEqual(["New"]);
    expect(db.all(sql.raw("SELECT * FROM change_items"))).toHaveLength(1);
  });
});

test("app meta stores and updates values", () => {
  const db = freshDb();
  expect(getMeta(db, "lastOpenDay")).toBeUndefined();
  setMeta(db, "lastOpenDay", "2026-11-30");
  setMeta(db, "lastOpenDay", "2026-12-01");
  expect(getMeta(db, "lastOpenDay")).toBe("2026-12-01");
});
