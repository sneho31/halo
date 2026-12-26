/* "I can work today" on a rest day: today gets the usual daily limit once, and the open work is planned again. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import { migrate } from "../../db/migrations";
import { getOverrides, listSessions, saveSettings, setMeta } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { isActive } from "../../engine/planner";
import { addDays, atMinutes, dayKey, planDay, weekday } from "../../engine/time";
import type { Task } from "../../engine/types";
import { travelTo } from "../clock";
import { addTask } from "../service";
import { usePlan } from "../store";

let mockDb: HaloDb;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("../notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));

const st = () => usePlan.getState();
const thu = new Date(2026, 11, 24).getTime();   // a Thursday
const now = atMinutes(thu, 10 * 60);
const task = (id: string, days: number, estimate: number): Task => ({ id, title: id, source: "", deadline: atMinutes(addDays(thu, days), 1439), estimate, effortSource: "words", type: "focus", createdAt: now, doneMin: 0 });
const todays = () => listSessions(mockDb).filter((s) => isActive(s) && planDay(s.start) === planDay(now));

beforeEach(async () => {
  jest.useFakeTimers({ now });
  travelTo(now);
  mockDb = drizzle(new (await initSqlJs()).Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  st().load();
  saveSettings(mockDb, { profile: { ...st().profile!, restDays: [weekday(thu)], assumed: [] }, voice: "chatty" });
  addTask(mockDb, task("report", 6, 240), now);
  addTask(mockDb, task("reading", 3, 120), now);
  st().load();
});
afterEach(() => { jest.useRealTimers(); });

test("a rest day keeps today free until the user says they can work", () => {
  expect(todays()).toEqual([]);
  st().workToday();
  expect(todays().length).toBeGreaterThan(0);
  expect(getOverrides(mockDb)[dayKey(planDay(now))]).toBe(st().profile!.dailyLimit);
  // it is said, with Undo, in the change card
  expect(st().change?.trigger).toBe("You work today, just this once");
});

test("Undo makes today a rest day again", () => {
  st().workToday();
  st().undoChange();
  expect(todays()).toEqual([]);
  expect(getOverrides(mockDb)[dayKey(planDay(now))]).toBeUndefined();
});

test("only today: next Thursday stays a rest day", () => {
  st().workToday();
  const next = addDays(thu, 7);
  expect(listSessions(mockDb).some((s) => isActive(s) && planDay(s.start) === planDay(next))).toBe(false);
  expect(st().profile!.restDays).toEqual([weekday(thu)]);
});
