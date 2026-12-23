/* The questions of the first run, with the real rules and database. */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { drizzle } from "drizzle-orm/sql-js";
import { SafeAreaProvider } from "react-native-safe-area-context";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));
jest.mock("../../mascot/Halo", () => ({ Halo: () => null }));
jest.mock("../../ui/AddForm", () => ({ AddForm: () => null }));
jest.mock("react-native-gesture-handler", () => ({ GestureDetector: ({ children }: { children: unknown }) => children, usePanGesture: () => null, useTapGesture: () => null, useCompetingGestures: () => null }));

/* eslint-disable import/first */
import { parseTask } from "../../ai/ruleParser";
import { setMeta } from "../../db/repo";
import { travelTo } from "../../state/clock";
import { usePlan } from "../../state/store";
import { ThemeProvider } from "../../ui/ThemeProvider";
import { Welcome } from "../Welcome";

const now = new Date(2026, 11, 22, 14).getTime();   // Tuesday
const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(async () => {
  jest.useFakeTimers({ now });
  travelTo(now);
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
});
afterEach(() => { jest.useRealTimers(); });

const open = async (step: string) => {
  setMeta(mockDb, "welcome", step);
  usePlan.getState().load();
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><Welcome /></ThemeProvider></SafeAreaProvider>);
};
const tap = async (name: string | RegExp) => { await fireEvent.press(screen.getByRole("button", { name })); await act(async () => {}); };
const type = async (label: string, text: string) => { await fireEvent.changeText(screen.getByLabelText(label), text); await fireEvent(screen.getByLabelText(label), "blur"); await act(async () => {}); };
const profile = () => usePlan.getState().profile!;

test("the question under a long plan is not part of the list that scrolls: it stays in reach at the bottom", async () => {
  const words = "Write the thesis by Saturday, 20 hours";
  setMeta(mockDb, "welcome", "task");
  usePlan.getState().load();
  const r = usePlan.getState().plan(parseTask(words, now), words)!;
  usePlan.getState().setFirstTask(r.taskId!);
  await open("preview");
  expect(screen.getAllByText(/^(Today|Tomorrow|\w{3} \d+ \w{3})$/).length).toBeGreaterThan(8);
  const inList = (el: ReturnType<typeof screen.getByText> | null): boolean => !!el && (el.type === "RCTScrollView" || inList(el.parent));
  expect(inList(screen.getAllByText("Today")[0])).toBe(true);
  expect(inList(screen.getByText("Yes, 3 quick questions"))).toBe(false);
  await tap("Yes, 3 quick questions");
  expect(usePlan.getState().welcome).toBe("q1");
  expect(screen.getByText("Your plan updates as you answer")).toBeTruthy();
});

test("sleep is asked in words that can't be read as holidays", async () => {
  await open("q1");
  expect(screen.getByText("When do you usually sleep?")).toBeTruthy();
  expect(screen.getByText("I won't plan anything then.")).toBeTruthy();
  expect(screen.queryByText("Your plan updates as you answer")).toBeNull();   // no task yet, so no plan to look at
});

test("no work hours are made up: none when the question is skipped, and none are chosen until a day is tapped", async () => {
  await open("q2");
  expect(screen.getByText("Tap the days you work or study.")).toBeTruthy();
  expect(screen.queryByLabelText("Starts")).toBeNull();
  await tap("Skip");
  expect(usePlan.getState()).toMatchObject({ welcome: "q3", profile: { workDays: [] } });
  expect(profile().assumed).toContain("work");       // still open, so HALO may ask once later
});

test("work can run past midnight, and the bedtime that is in its way moves with one tap", async () => {
  await open("q2");
  await tap("Mon");
  await type("Starts", "9:00");
  await tap("Starts, AM");
  expect(profile()).toMatchObject({ workDays: [1], workStart: 1260 });
  await type("Ends", "1:00");
  await tap(/^Ends, PM/).catch(() => {});            // already AM when the box could tell
  expect(profile()).toMatchObject({ workStart: 1260, workEnd: 1500 });
  expect(screen.getByText("That runs past your bedtime, 11:00\u00a0PM.")).toBeTruthy();
  await tap("Sleep from 1:00\u00a0AM to 9:00\u00a0AM");
  expect(profile()).toMatchObject({ sleep: 60, wake: 540, workEnd: 1500 });
  expect(screen.queryByText(/^That runs past/)).toBeNull();
});
