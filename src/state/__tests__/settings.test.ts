/* Settings through the app's state: the clock, and hours that can't go where something else is. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import { migrate } from "../../db/migrations";
import { getMeta, saveSettings, setMeta } from "../../db/repo";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";
import { fmtClock } from "../../engine/time";
import { usePlan } from "../store";

let mockDb: HaloDb;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("../notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));

const st = () => usePlan.getState();
beforeEach(async () => {
  mockDb = drizzle(new (await initSqlJs()).Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  st().load();
});

test("the clock is 12-hour until the user picks 24-hour, and their pick stays", () => {
  expect([st().prefs.clock, fmtClock(1050)]).toEqual(["12h", "5:30\u00a0PM"]);
  st().setPref("clock", "24h");
  st().load();
  expect([st().prefs.clock, fmtClock(1050)]).toEqual(["24h", "17:30"]);
});

test("only sleep is guessed: nobody works until they say so", () => {
  expect(st().profile).toMatchObject({ sleep: 1380, wake: 420, workDays: [] });
  expect(st().commitments).toEqual([]);
});

test("the work hours the first version guessed are taken out once; hours the user gave stay", () => {
  const p = { ...st().profile!, workDays: [1, 2, 3, 4, 5] };
  const open = (assumed: string[], guess = "") => {
    saveSettings(mockDb, { profile: { ...p, assumed }, voice: "chatty" });
    setMeta(mockDb, "workGuess", guess);
    setMeta(mockDb, "asked", "sleep,work,chronotype");
    st().load();
    return [st().profile!.workDays, getMeta(mockDb, "asked")];
  };
  expect(open(["sleep", "work"])).toEqual([[], "sleep,chronotype"]);   // and HALO may ask about work once more
  expect(open(["sleep"])).toEqual([[1, 2, 3, 4, 5], "sleep,work,chronotype"]);
  expect(open(["sleep", "work"], "gone")).toEqual([[1, 2, 3, 4, 5], "sleep,work,chronotype"]);
});

test("hours on top of something else are not saved, and HALO names what is there", () => {
  st().updateProfile({ workDays: [1, 2, 3, 4, 5] });
  st().updateProfile({ workEnd: 1410 });   // work until 23:30, asleep from 23:00
  expect(st().halo!.text).toMatch(/on top of “?"?Sleep/);
  expect(st().profile!.workEnd).toBe(1020);
  st().updateProfile({ wake: 600 });   // asleep until 10:00, work from 9:00
  expect(st().halo!.text).toMatch(/on top of “?"?Work/);
  expect(st().profile!.wake).toBe(420);
});
