/* Backup through the app's state, as the screens use it, with a pretend Drive. */
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb;
let mockKept: string | null = null;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {}, notifyAllowed: async () => false }));
jest.mock("../drive", () => ({ drive: jest.requireActual("../demo").demoDrive({ read: () => mockKept, write: (v: string) => { mockKept = v; } }) }));

import { parseTask } from "../../ai/ruleParser";
import { CalError } from "../../calendar/source";
import { listTasks, setMeta } from "../../db/repo";
import { usePlan } from "../../state/store";
import { drive } from "../drive";
import { getBackup } from "../saved";
import type { BackupFile } from "../source";
import { EVERY_MS, outdated, SOON_MS, useBackup, watchBackup } from "../store";

let SQL: SqlJsStatic;
let stop = () => {};
const b = () => useBackup.getState();
const add = (text: string) => usePlan.getState().plan(parseTask(text, Date.now()), text);
const phone = () => {
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  usePlan.getState().load();
  useBackup.setState({ busy: null, files: null, draft: null });
  b().refresh();
};
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(() => { jest.useFakeTimers({ now: new Date(2026, 11, 1, 12) }); mockKept = null; phone(); });
afterEach(() => { stop(); stop = () => {}; watchBackup()();   // no timer left for the next test
  jest.restoreAllMocks(); jest.useRealTimers(); });

const connect = async () => { expect(await b().connect()).toBeNull(); expect(await b().turnOn()).toBeNull(); };

test("turn on, back up, and bring it back on a new phone", async () => {
  add("Write report by Friday, 3 hours");
  await connect();
  expect(b().saved).toMatchObject({ on: true, status: "ok", account: "you@example.com" });
  expect(b().files).toHaveLength(1);

  phone();
  expect(listTasks(mockDb)).toHaveLength(0);
  expect(await b().connect()).toBeNull();
  expect(b().files).toMatchObject([{ tasks: 1 }]);
  expect(await b().restore(b().files![0].id)).toEqual({ error: null, calendar: false });
  expect(usePlan.getState().tasks.map((t) => t.title)).toEqual(["Write report"]);
  expect(b().saved.on).toBe(true);   // and it goes on being backed up
});

test("by itself: a moment after a change, then at most every half hour, and never when nothing changed", async () => {
  const save = jest.spyOn(drive, "save");
  await connect();
  expect(save).not.toHaveBeenCalled();   // nothing on this phone yet
  stop = watchBackup();
  add("Write report by Friday, 3 hours");
  await jest.advanceTimersByTimeAsync(SOON_MS + 10);
  expect(save).toHaveBeenCalledTimes(1);
  add("Pay the bill tomorrow, 15 minutes");
  add("Read chapter 4 by Saturday, 2 hours");
  await jest.advanceTimersByTimeAsync(EVERY_MS - 60_000);
  expect(save).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(2 * 60_000);
  expect(save).toHaveBeenCalledTimes(2);
  usePlan.getState().load();
  await jest.advanceTimersByTimeAsync(2 * EVERY_MS);
  expect(save).toHaveBeenCalledTimes(2);
});

test("offline: the plan is untouched, and the next change tries again", async () => {
  add("Write report by Friday, 3 hours");
  await connect();
  stop = watchBackup();
  const save = jest.spyOn(drive, "save").mockRejectedValueOnce(new CalError("offline"));
  add("Pay the bill tomorrow, 15 minutes");
  await jest.advanceTimersByTimeAsync(EVERY_MS + 1000);
  expect(b().saved.status).toBe("offline");
  usePlan.getState().load();   // HALO is opened again
  await jest.advanceTimersByTimeAsync(SOON_MS + 10);
  expect(save).toHaveBeenCalledTimes(2);
  expect(b().saved.status).toBe("ok");
});

test("a lost sign-in is said once, and signing in again goes on", async () => {
  add("Write report by Friday, 3 hours");
  await connect();
  add("Pay the bill tomorrow, 15 minutes");
  jest.spyOn(drive, "save").mockRejectedValueOnce(new CalError("signIn"));
  expect(await b().backUp()).toBe("signIn");
  expect(usePlan.getState().halo?.text).toContain("sign in to Google again");
  await connect();
  expect(b().saved.status).toBe("ok");
});

test("a restore from settings backs up this phone first, and stops when that doesn't work", async () => {
  add("Write report by Friday, 3 hours");
  await connect();
  const first = b().files![0].id;
  add("Pay the bill tomorrow, 15 minutes");
  jest.setSystemTime(Date.now() + 60_000);
  const save = jest.spyOn(drive, "save").mockRejectedValueOnce(new CalError("offline"));
  expect(await b().restore(first)).toEqual({ error: "offline" });
  expect(usePlan.getState().tasks).toHaveLength(2);
  expect(await b().restore(first)).toMatchObject({ error: null });
  expect(save).toHaveBeenCalledTimes(2);
  expect(usePlan.getState().tasks).toHaveLength(1);
  // what was there a moment ago can be brought back
  expect((await drive.list())[0].tasks).toBe(2);
});

test("a damaged backup changes nothing", async () => {
  add("Write report by Friday, 3 hours");
  await connect();
  const bad = await drive.save({ device: "x", phone: "x", tasks: 1 }, "{\"app\":\"halo\"}");
  expect(await b().restore(bad.id)).toEqual({ error: "broken" });
  expect(usePlan.getState().tasks).toHaveLength(1);
  expect(b().busy).toBeNull();
});

test("demo data is never backed up", async () => {
  usePlan.getState().demoWeek();
  const save = jest.spyOn(drive, "save");
  expect(await b().connect()).toBeNull();
  expect(await b().turnOn()).toBe("demo");
  expect(save).not.toHaveBeenCalled();
});

test("turning it off keeps the backups; deleting them removes every phone's", async () => {
  add("Write report by Friday, 3 hours");
  await drive.save({ device: "old", phone: "Old phone", tasks: 3 }, "{}");
  await connect();
  const out = jest.spyOn(drive, "signOut");
  await b().turnOff();
  expect(out).toHaveBeenLastCalledWith(undefined);
  expect(await drive.list()).toHaveLength(2);
  expect(getBackup(mockDb)).toMatchObject({ on: false, account: "" });
  await connect();
  expect(await b().removeAll()).toBeNull();
  expect(await drive.list()).toHaveLength(0);
  expect(out).toHaveBeenLastCalledWith(true);
  expect(b().saved.on).toBe(false);
});

test("leaving before choosing turns nothing on", async () => {
  await b().connect();
  b().cancel();
  expect(b()).toMatchObject({ draft: null, files: null, saved: { on: false } });
});

test("each phone keeps its newest copy of its last three days, and never touches another phone's", () => {
  const f = (id: string, device: string, day: number, hour: number): BackupFile => ({ id, device, phone: "", tasks: 1, at: new Date(2026, 11, day, hour).getTime() });
  const files = [f("a", "me", 9, 20), f("b", "me", 9, 10), f("c", "me", 8, 10), f("d", "me", 5, 9), f("e", "me", 5, 8), f("g", "me", 1, 9), f("x", "other", 1, 1), f("y", "other", 1, 0)];
  expect(outdated(files, "me").map((x) => x.id)).toEqual(["b", "e", "g"]);
});
