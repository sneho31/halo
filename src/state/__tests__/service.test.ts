import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { parseTask } from "../../ai/ruleParser";
import { corrected, isActive } from "../../engine/planner";
import { MIN } from "../../engine/time";
import { migrate } from "../../db/migrations";
import { listChangeSets, listCommitments, listSessions, listTasks } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { addCommitment, addTask, commitmentFromParsed, DEFAULT_EFFORT_MIN, taskFromParsed } from "../service";

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
function freshDb(): HaloDb {
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  return db;
}

const now = new Date(2026, 10, 30, 19, 20).getTime(); // Mon 30 Nov 2026, 19:20
const add = (db: HaloDb, text: string) => {
  const p = parseTask(text, now);
  const t = taskFromParsed(p, text, now)!;
  return { task: t, ...addTask(db, t, now) };
};

describe("from what HALO understood", () => {
  test("a sentence with a deadline and effort becomes a task", () => {
    const text = "Client proposal by Friday, about 5 hours";
    expect(taskFromParsed(parseTask(text, now), text, now, "t1")).toMatchObject({
      id: "t1", title: "Client proposal", source: text, estimate: 300, effortSource: "words", type: "focus", doneMin: 0,
    });
  });
  test("no effort given: the parser's guess, marked as a guess", () => {
    // "clean" is a quick job, so the parser guesses 30 min rather than the general default
    expect(taskFromParsed(parseTask("Clean the garage by Sunday", now), "", now)).toMatchObject({ estimate: 30, effortSource: "guess" });
    expect(taskFromParsed({ ...parseTask("Plan the trip by Sunday", now), estimate: undefined }, "", now)?.estimate).toBe(DEFAULT_EFFORT_MIN);
  });
  test("no deadline yet: not a task to plan", () => {
    expect(taskFromParsed(parseTask("Clean the room", now), "", now)).toBeNull();
  });
  test("a weekly time becomes a commitment, not a task", () => {
    const p = parseTask("Gym every Tuesday 18:00 to 19:00", now);
    expect(taskFromParsed(p, "", now)).toBeNull();
    expect(commitmentFromParsed(p, "c1")).toEqual({ id: "c1", title: "Gym", days: [2], start: 1080, end: 1140 });
  });
});

describe("Plan it", () => {
  test("a new task is planned and saved, and reads back from the database", () => {
    const db = freshDb();
    const { task, unplaced } = add(db, "Client proposal by Friday, about 5 hours");
    expect(unplaced).toBe(0);
    expect(listTasks(db)).toEqual([task]);
    const ses = listSessions(db).filter((s) => s.taskId === task.id && isActive(s));
    expect(ses.reduce((a, s) => a + (s.end - s.start) / MIN, 0)).toBeGreaterThanOrEqual(300);
  });

  test("a second task fits around the first; nothing of the first moves", () => {
    const db = freshDb();
    add(db, "Client proposal by Friday, about 5 hours");
    const before = listSessions(db);
    const { unplaced, moved } = add(db, "Read chapter 4 by Thursday, 2 hours");
    expect(unplaced).toBe(0);
    expect(moved).toEqual([]);
    for (const s of before) expect(listSessions(db)).toContainEqual(s);
  });

  test("a task too big for its deadline saves what fits and reports the rest", () => {
    const db = freshDb();
    const { task, unplaced, needed } = add(db, "Write the thesis by tomorrow, 20 hours");
    expect(unplaced).toBeGreaterThan(0);
    expect(needed).toBe(1200);   // the 20 h they asked for: the margin is left out when even those do not fit
    expect(listTasks(db).map((t) => t.id)).toEqual([task.id]);
  });

  test("a new commitment moves the sessions it clashes with, and records the change for Undo", () => {
    const db = freshDb();
    add(db, "Client proposal by Friday, about 5 hours");
    const tue = listSessions(db).find((s) => new Date(s.start).getDay() === 2 && isActive(s));
    expect(tue).toBeDefined();   // the plan uses Tuesday evening
    const from = new Date(tue!.start), to = new Date(tue!.end);
    const c = { id: "c1", title: "Evening class", days: [2], start: from.getHours() * 60 + from.getMinutes(), end: to.getHours() * 60 + to.getMinutes() };
    const { moved } = addCommitment(db, c, now);
    expect(listCommitments(db)).toEqual([c]);
    expect(moved.map((m) => m.oldId)).toContain(tue!.id);
    expect(listSessions(db).some((s) => s.id === tue!.id)).toBe(false);
    expect(listChangeSets(db)).toHaveLength(1);
    expect(listChangeSets(db)[0]).toMatchObject({ trigger: "Evening class added", applied: true });
  });
});

describe("demo week", () => {
  test("a busy week: every line is understood, the plan keeps the rules, and there is some history", () => {
    const { seedDemo, DEMO_LINES } = require("../demo") as typeof import("../demo");
    const { problems } = require("../../engine/testing/invariants") as typeof import("../../engine/testing/invariants");
    const { loadPlanInput } = require("../../db/repo") as typeof import("../../db/repo");
    const db = freshDb();
    seedDemo(db, now);
    const tasks = listTasks(db);
    expect(tasks).toHaveLength(DEMO_LINES.length - 3 + 1);   // 3 fixed times; plus yesterday's finished task
    expect(listCommitments(db).map((c) => c.title).sort()).toEqual(["Gym", "Spanish class", "Team meeting"]);
    expect(new Set(tasks.map((t) => t.type))).toEqual(new Set(["focus", "routine", "learning"]));
    expect(tasks.filter((t) => t.done).map((t) => t.title)).toEqual(["Return library books"]);
    const proposal = tasks.find((t) => t.title === "Client proposal")!;
    expect(proposal.doneMin).toBe(60);
    const planned = listSessions(db).filter((x) => x.taskId === proposal.id && isActive(x)).reduce((a, x) => a + (x.end - x.start) / MIN, 0);
    expect(planned + proposal.doneMin).toBeLessThanOrEqual(corrected(proposal) + 15);   // only the rest is planned
    const ses = listSessions(db);
    expect(ses.filter((x) => x.state === "done")).toHaveLength(2);
    expect(ses.filter(isActive).length).toBeGreaterThan(15);
    expect(problems(loadPlanInput(db, now), ses)).toEqual([]);
    seedDemo(db, now);   // a second call adds nothing
    expect(listTasks(db)).toHaveLength(tasks.length);
  });
});
