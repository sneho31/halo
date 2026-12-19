import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import { listSessions, listTasks } from "../../db/repo";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { corrected } from "../../engine/planner";
import type { Session, Task } from "../../engine/types";
import { addToBook, CAL_HI, learnedFactor, taskRatio, type CalBook } from "../calibration";
import { endFocus } from "../service";
import { seedDemo } from "../demo";

const task = (id: string, estimate: number): Task => ({ id, title: id, source: id, deadline: 0, estimate, effortSource: "words", type: "focus", priority: "normal", createdAt: 0, doneMin: 0, done: true });
const ses = (taskId: string, worked: number, timed?: number): Session => ({ id: `${taskId}-${worked}`, taskId, start: 0, end: 0, state: "done", worked, timed, reason: "", more: [] });

test("learns only from tasks the timer measured", () => {
  expect(taskRatio(task("a", 60), [ses("a", 90, 90)])).toBe(1.5);
  expect(taskRatio(task("a", 60), [ses("a", 90)])).toBeNull();   // marked done by hand: not measured
  expect(taskRatio({ ...task("a", 60), done: false }, [ses("a", 90, 90)])).toBeNull();
});

test("after 5 tasks of a type, their average replaces the default margin, within 0.6–2.5", () => {
  let book: CalBook = {};
  for (let i = 0; i < 4; i++) book = addToBook(book, task(`t${i}`, 60), 1.2);
  expect(learnedFactor(book, "focus")).toBeNull();
  book = addToBook(book, task("t4", 60), 1.7);
  expect(learnedFactor(book, "focus")).toBe(1.3);
  expect(learnedFactor(book, "routine")).toBeNull();
  for (let i = 0; i < 10; i++) book = addToBook(book, task(`x${i}`, 60), 9);
  expect(learnedFactor(book, "focus")).toBe(CAL_HI);
  // the same task counted once
  expect(addToBook(addToBook({}, task("a", 60), 1), task("a", 60), 2).focus).toEqual([{ id: "a", r: 2 }]);
  // a learned factor drives the margin
  expect(corrected({ ...task("n", 120), done: false, factor: 1.5 })).toBe(180);
});

test("finishing a focus session records timed minutes; finishing the whole task clears its other sessions", async () => {
  const SQL = await initSqlJs();
  const db = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(db);
  const now = new Date(2026, 11, 1, 8).getTime();
  seedDemo(db, now);
  const s = listSessions(db).filter((x) => x.state === "planned").sort((a, b) => a.start - b.start)[0];
  const t = endFocus(db, s.id, "done", 22, s.end)!;
  const after = listSessions(db).find((x) => x.id === s.id)!;
  expect([after.state, after.worked, after.timed]).toEqual(["done", 22, 22]);
  expect(t.doneMin).toBeGreaterThanOrEqual(22);
  const s2 = listSessions(db).find((x) => x.taskId === t.id && x.state === "planned" && x.id !== s.id);
  if (s2) {
    const done = endFocus(db, s2.id, "task", 30, s2.end)!;
    expect(done.done).toBe(true);
    expect(listSessions(db).filter((x) => x.taskId === t.id && x.state === "planned")).toEqual([]);
    expect(listTasks(db).find((x) => x.id === t.id)!.done).toBe(true);
  }
});
