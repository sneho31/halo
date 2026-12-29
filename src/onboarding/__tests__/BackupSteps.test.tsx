/* Coming back to HALO, and turning backup on, as someone taps through the first run. */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { drizzle } from "drizzle-orm/sql-js";
import { SafeAreaProvider } from "react-native-safe-area-context";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb;
let mockKept: string | null = null;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {}, notifyAllowed: async () => false }));
jest.mock("../../mascot/Halo", () => ({ Halo: () => null }));
jest.mock("../../ui/AddForm", () => ({ AddForm: () => null }));
jest.mock("../../backup/drive", () => ({ drive: jest.requireActual("../../backup/demo").demoDrive({ read: () => mockKept, write: (v: string) => { mockKept = v; } }) }));
jest.mock("react-native-gesture-handler", () => ({ GestureDetector: ({ children }: { children: unknown }) => children, usePanGesture: () => null, useTapGesture: () => null, useCompetingGestures: () => null }));

import { parseTask } from "../../ai/ruleParser";
import { drive } from "../../backup/drive";
import { useBackup } from "../../backup/store";
import { setMeta } from "../../db/repo";
import { usePlan } from "../../state/store";
import { ThemeProvider } from "../../ui/ThemeProvider";
import { Welcome } from "../Welcome";

const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let SQL: SqlJsStatic;
const phone = () => {
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  usePlan.setState({ halo: null });
  usePlan.getState().load();
  useBackup.setState({ busy: null, files: null, draft: null });
  useBackup.getState().refresh();
};
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(() => { mockKept = null; phone(); });
const st = () => usePlan.getState();
const add = (words: string) => st().plan(parseTask(words, Date.now()), words);
const open = async (step: string) => {
  setMeta(mockDb, "welcome", step);
  st().load();
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><Welcome /></ThemeProvider></SafeAreaProvider>);
};
const tap = async (name: string) => { await fireEvent.press(screen.getByRole("button", { name })); await act(async () => { await new Promise((r) => setTimeout(r, 50)); }); };
/** Another phone with one task, backed up. */
const oldPhone = async () => {
  add("Write report in 5 days, 3 hours");
  await useBackup.getState().connect();
  await useBackup.getState().turnOn();
  phone();
};

test("someone who used HALO before gets their plan back, without the questions", async () => {
  await oldPhone();
  await open("hello");
  await tap("I've used HALO before");
  await tap("Continue with Google");
  expect(screen.getByText("I found your backup")).toBeTruthy();
  expect(screen.getByText("From just now, with 1 task.")).toBeTruthy();
  await tap("Restore");
  expect(st().tasks).toHaveLength(1);
  expect(st().welcome).toBe("reminders");   // this phone doesn't allow reminders yet
  await tap("Not now");
  expect(st().welcome).toBe("done");        // backup is on already, so it isn't offered
  expect(st().halo?.text).toBe("Your plan is back.");
});

test("no backup there: said plainly, and starting fresh goes on as for anyone new", async () => {
  await open("restore");
  await tap("Continue with Google");
  expect(screen.getByText("No backup in this account")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try another account" })).toBeTruthy();
  await tap("Start fresh");
  expect(st().welcome).toBe("task");
});

test("starting fresh keeps the old backup", async () => {
  await oldPhone();
  await open("restore");
  await tap("Continue with Google");
  await tap("Start fresh");
  expect(st().welcome).toBe("task");
  expect(await drive.list()).toHaveLength(1);
});

test("someone new is offered backup last; not now changes nothing", async () => {
  add("Write report in 5 days, 3 hours");
  await open("reminders");
  await tap("Not now");
  expect(screen.getByText("Keep your plan safe?")).toBeTruthy();
  await tap("Not now");
  expect(st().welcome).toBe("done");
  expect(useBackup.getState().saved.on).toBe(false);
});

test("backing up with an account that has one already: the user chooses, and nothing is lost", async () => {
  await oldPhone();
  add("Pay the bill tomorrow, 15 minutes");
  add("Call the bank tomorrow, 30 minutes");
  await open("backup");
  await tap("Back up with Google");
  expect(screen.getByText("I found your backup")).toBeTruthy();
  await tap("Restore");
  expect(st().tasks.map((t) => t.title)).toEqual(["Write report"]);
  expect((await drive.list()).map((f) => f.tasks).sort()).toEqual([1, 2]);   // the plan made here is in Drive too
});
