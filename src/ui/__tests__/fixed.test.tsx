/* Adding a fixed time by hand, with typed times and the real rules and database (the dial has tests of its own). */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { drizzle } from "drizzle-orm/sql-js";
import { SafeAreaProvider } from "react-native-safe-area-context";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb;
let mockParams: Record<string, string> = {};
const mockBack = jest.fn();
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: () => mockBack() }, useLocalSearchParams: () => mockParams }));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));
jest.mock("../dial/DayDial", () => ({ DayDial: () => null }));
// a finger on the ruler needs the phone; its steps for screen readers do the same
jest.mock("react-native-gesture-handler", () => ({ GestureDetector: ({ children }: { children: unknown }) => children, usePanGesture: () => null, useTapGesture: () => null, useCompetingGestures: () => null }));

/* eslint-disable import/first */
import FixedTime from "../../app/fixed";
import { listCommitments, saveCommitment, setMeta } from "../../db/repo";
import { travelTo } from "../../state/clock";
import { usePlan } from "../../state/store";
import { ThemeProvider } from "../ThemeProvider";

const now = new Date(2026, 11, 22, 14).getTime();   // Tuesday
const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(async () => {
  jest.useFakeTimers({ now });
  travelTo(now);
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  usePlan.getState().load();
  usePlan.getState().saveFixed({ id: "dinner", title: "Dinner", days: [2], start: 1200, end: 1270 });   // Tuesday 20:00 – 21:10
  mockBack.mockClear();
  mockParams = { day: "2", start: "1080", end: "1140" };   // 18:00 – 19:00
});
afterEach(() => { jest.useRealTimers(); });

const open = async (clock: "12h" | "24h") => {
  usePlan.getState().setPref("clock", clock);
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><FixedTime /></ThemeProvider></SafeAreaProvider>);
  await fireEvent.changeText(screen.getByPlaceholderText("e.g. Gym"), "Class");
};

const box = (name: "From" | "To") => screen.getByLabelText(name);
const times = () => [box("From").props.value, box("To").props.value];
const type = async (name: "From" | "To", keys: string) => {
  for (const [i, k] of [...keys].entries()) await fireEvent.changeText(box(name), i ? box(name).props.value + k : k);
};
const save = async () => { await fireEvent.press(screen.getByRole("button", { name: "Save" })); await act(async () => {}); };
const mine = () => listCommitments(mockDb).find((x) => x.title === "Class");

test("both times are typed, to the minute; a new start keeps the length", async () => {
  await open("24h");
  await type("From", "1715");
  expect(times()).toEqual(["17:15", "18:15"]);
  await type("To", "1925");
  await save();
  expect(mine()).toMatchObject({ days: [2], start: 1035, end: 1165 });
  expect(mockBack).toHaveBeenCalled();
});

test("Save right after typing takes the half-typed time", async () => {
  await open("24h");
  await type("From", "19");
  await save();
  expect(mine()).toMatchObject({ start: 1140, end: 1200 });
});

test("a start before something booked is shorter, and one right after it fits to the minute", async () => {
  await open("24h");
  await type("From", "1920");
  expect(times()).toEqual(["19:20", "20:00"]);
  expect(screen.getByText("Stops at 20:00: Dinner on Tu")).toBeTruthy();
  await type("From", "2110");
  expect(times()).toEqual(["21:10", "21:50"]);
  expect(screen.queryByText(/^Stops at/)).toBeNull();
});

test("a time that is booked goes to the nearest free one and says why; Save waits until they have seen it", async () => {
  await open("24h");
  await type("From", "20");
  await save();
  expect(times()).toEqual(["19:00", "20:00"]);
  expect(screen.getByText("Dinner is there on Tu. Nearest free: 19:00.")).toBeTruthy();
  expect(mine()).toBeUndefined();
  expect(mockBack).not.toHaveBeenCalled();
  await type("To", "2030");
  expect(times()).toEqual(["19:00", "20:00"]);
  expect(screen.getByText("Stops at 20:00: Dinner on Tu")).toBeTruthy();
  await save();
  expect(mine()).toMatchObject({ start: 1140, end: 1200 });
});

test("one ruler moves the time that was picked last, and goes past what is booked", async () => {
  await open("24h");
  const later = async (name: string, times = 1) => { while (times--) await fireEvent(screen.getByLabelText(name), "accessibilityAction", { nativeEvent: { actionName: "increment" } }); };
  await later("From, on the ruler", 2);
  expect(times()).toEqual(["18:30", "19:30"]);
  await fireEvent(box("To"), "focus");
  expect(screen.queryByLabelText("From, on the ruler")).toBeNull();
  await later("To, on the ruler", 3);
  expect(times()).toEqual(["18:30", "20:00"]);
  expect(screen.getByText("Stops at 20:00: Dinner on Tu")).toBeTruthy();
});

describe("past midnight", () => {
  const profile = () => usePlan.getState().profile!;

  test("9 PM to 1 AM is saved as it is said, once bedtime has moved for it", async () => {
    mockParams = { day: "1", start: "1080", end: "1140" };   // Monday
    usePlan.getState().updateProfile({ sleep: 1380, wake: 420 }, ["sleep"]);
    await open("12h");
    await type("From", "9");
    await fireEvent(box("From"), "blur");
    await type("To", "1");
    await fireEvent(box("To"), "blur");
    expect(times()).toEqual(["9:00", "11:00"]);
    expect(screen.getByText("Stops at 11:00 PM: Sleep on Mo")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "To, PM" }));   // "it says PM, I meant AM": the way out stays
    expect(times()).toEqual(["9:00", "11:00"]);
    await fireEvent.press(screen.getByRole("button", { name: "Move bedtime to 1:00 AM" }));
    expect(profile()).toMatchObject({ sleep: 60, wake: 420 });
    expect(times()).toEqual(["9:00", "1:00"]);
    expect(screen.queryByRole("button", { name: /^Move bedtime/ })).toBeNull();
    await save();
    expect(mine()).toMatchObject({ days: [1], start: 1260, end: 1500 });
  });

  test("a night HALO only guessed moves as a whole, and says so on the button", async () => {
    mockParams = { day: "1", start: "1260", end: "1320" };
    await open("24h");
    await type("To", "0100");
    await fireEvent.press(screen.getByRole("button", { name: "Sleep from 1:00 to 9:00" }));
    expect(profile()).toMatchObject({ sleep: 60, wake: 540 });
    expect(profile().assumed).not.toContain("sleep");
    expect(times()).toEqual(["21:00", "1:00"]);
  });

  test("the morning after is taken, the same morning is free", async () => {
    usePlan.getState().updateProfile({ sleep: 120, wake: 540 }, ["sleep"]);
    usePlan.getState().saveFixed({ id: "shift", title: "Shift", days: [1], start: 1260, end: 1500 });   // Monday 21:00 – 1:00
    mockParams = { day: "2", start: "0", end: "60" };        // Tuesday 0:00 – 1:00
    await open("24h");
    expect(screen.getByText("This overlaps Shift on Mo, 21:00 – 1:00. Move it to save.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Next free time" }));
    expect(times()).toEqual(["1:00", "2:00"]);
    await fireEvent.press(screen.getByRole("button", { name: "Monday" }));
    await fireEvent.press(screen.getByRole("button", { name: "Tuesday" }));
    await type("From", "0015");
    await save();
    expect(mine()).toMatchObject({ days: [1], start: 15, end: 75 });
  });

  test("a one-off that is over is no longer in the way of a weekly time", async () => {
    saveCommitment(mockDb, { id: "old", title: "Team meeting", days: [], date: "2026-12-15", start: 1080, end: 1140 }, now);   // last Tuesday
    usePlan.getState().load();
    await open("24h");
    await save();
    expect(mine()).toMatchObject({ days: [2], start: 1080, end: 1140 });
  });
});

test("on a 12-hour clock a time keeps its half of the day, and the button beside it flips it", async () => {
  await open("12h");
  expect(times()).toEqual(["6:00", "7:00"]);
  await type("From", "515");
  expect(times()).toEqual(["5:15", "6:15"]);
  await fireEvent.press(screen.getByRole("button", { name: "From, PM" }));   // 5:15 AM is still night
  expect(times()).toEqual(["7:00", "8:00"]);
  expect(screen.getByText("Sleep is there on Tu. Nearest free: 7:00 AM.")).toBeTruthy();
  await save();
  expect(mine()).toMatchObject({ start: 420, end: 480 });
});
