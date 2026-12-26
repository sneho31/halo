/* After "Plan it" HALO only says where the task went; questions, and what a first step is, wait for a later visit. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import { parseTask } from "../../ai/ruleParser";
import { migrate } from "../../db/migrations";
import { getSettings, saveSettings, setMeta } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { travelTo } from "../clock";
import { usePlan } from "../store";

let mockDb: HaloDb;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("../notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));

const st = () => usePlan.getState();
const day = (d: number, h: number) => new Date(2026, 11, d, h).getTime();   // 24 December is a Thursday
const add = (text: string, now: number) => { const r = st().plan(parseTask(text, now), text)!; st().tellAdded(r, r.taskId, r.title); return r.taskId!; };
/** HALO is opened, or comes back */
const visit = (now: number) => { jest.setSystemTime(now); travelTo(now); st().hideHalo(false); st().load(); st().askLater(); return st().haloView === "shown" ? st().halo?.ask?.options[0].step?.taskId ?? null : null; };

beforeEach(async () => {
  jest.useFakeTimers({ now: day(24, 9) });
  travelTo(day(24, 9));
  mockDb = drizzle(new (await initSqlJs()).Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  saveSettings(mockDb, { profile: { ...getSettings(mockDb, day(24, 9)).profile, assumed: [] }, voice: "chatty" });
  st().load();
});
afterEach(() => { jest.useRealTimers(); });

test("adding says one line and asks nothing", () => {
  add("Econ CT by 6 jan, 6 hours", day(24, 9));
  expect(st().halo?.text).toMatch(/^I planned \d+ sessions before Wed 6 Jan\.$/);
  expect(st().halo?.ask).toBeUndefined();
});

test("the lesson comes on a later visit, once a day, for two tasks", () => {
  const ids = [add("Econ CT by 6 jan, 6 hours", day(24, 9)), add("Biology report by 7 jan, 6 hours", day(24, 9)), add("History essay by 8 jan, 6 hours", day(24, 9))];
  expect(visit(day(24, 9) + 60_000)).toBeNull();   // only just added
  const first = visit(day(24, 12));
  expect(ids).toContain(first);
  expect(visit(day(24, 18))).toBeNull();
  const second = visit(day(26, 12));
  expect(ids).toContain(second);
  expect(second).not.toBe(first);
  expect(visit(day(28, 13))).toBeNull();
});

test("no lesson for someone who has written a step", () => {
  const id = add("Econ CT by 6 jan, 6 hours", day(24, 9));
  st().editTask(id, { firstStep: "Open the book" });
  expect(visit(day(24, 12))).toBeNull();
});

test("a full day is asked about on a later visit too, not when the task is added", () => {
  saveSettings(mockDb, { profile: { ...st().profile!, assumed: ["dailyLimit"] }, voice: "chatty" });
  st().load();
  add("Econ CT by tomorrow, 10 hours", day(24, 9));
  expect(st().halo?.ask).toBeUndefined();
  visit(day(24, 12));
  expect(st().halo?.ask?.id).toBe("dailyLimit");
});
