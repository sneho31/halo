/* Changing the times in Your day from their boxes and rulers, with the real rules and database (the dial has tests of its own). */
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
jest.mock("react-native-gesture-handler", () => ({ GestureDetector: ({ children }: { children: unknown }) => children, usePanGesture: () => null, useTapGesture: () => null, useCompetingGestures: () => null }));
jest.mock("../dial/DayDial", () => {
  const { Text } = require("react-native");
  return { DayDial: ({ center }: { center: { big: string } }) => <Text testID="middle">{center.big}</Text>, dialSpan: () => "" };
});
jest.mock("../dial/WeekStrip", () => ({ WeekStrip: () => null }));
// the other pages of the same file
jest.mock("../AiSettings", () => ({ AiSettings: () => null }));
jest.mock("../FocusSettings", () => ({ FocusSettings: () => null }));
jest.mock("../settings/CalendarSettings", () => ({ CalendarSettings: () => null }));
jest.mock("../settings/LookPickers", () => ({ ThemePicker: () => null }));

import { saveCommitment, setMeta } from "../../db/repo";
import { fmtDur } from "../../engine/time";
import { travelTo } from "../../state/clock";
import { usePlan } from "../../state/store";
import { FixedTimes } from "../settings/Sections";
import { ThemeProvider } from "../ThemeProvider";

const now = new Date(2026, 11, 21, 14).getTime();   // Monday
const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(async () => {
  jest.useFakeTimers({ now });
  travelTo(now);
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  const s = usePlan.getState();
  s.load();
  s.setPref("clock", "24h");
  s.updateProfile({ sleep: 1380, wake: 420, workDays: [1, 2, 3], workStart: 540, workEnd: 1020 }, [], true);
  s.saveFixed({ id: "gym", title: "Gym", days: [1], start: 440, end: 500 });       // Monday 7:20 – 8:20
  s.saveFixed({ id: "class", title: "Class", days: [1], start: 1080, end: 1170 });  // Monday 18:00 – 19:30
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><FixedTimes /></ThemeProvider></SafeAreaProvider>);
});
afterEach(() => { jest.useRealTimers(); });

const open = async (name: RegExp) => { await fireEvent.press(screen.getByRole("button", { name })); };
const type = async (label: string, keys: string) => {
  const box = () => screen.getByLabelText(label);
  for (const [i, k] of [...keys].entries()) await fireEvent.changeText(box(), i ? box().props.value + k : k);
  await act(async () => {});
};
const profile = () => usePlan.getState().profile!;
const classTime = () => { const x = usePlan.getState().commitments.find((y) => y.id === "class")!; return [x.start, x.end]; };

test("a start or an end stops at what is booked, to the minute, and says so", async () => {
  await open(/^Work/);
  await type("Starts", "0730");
  expect(profile()).toMatchObject({ workStart: 500, workEnd: 1020 });
  expect(screen.getByText("Stops at 8:20: Gym on Mo")).toBeTruthy();
  await type("Ends", "1650");
  expect(profile().workEnd).toBe(1010);
  expect(screen.queryByText(/^Stops at/)).toBeNull();
});

test("a meeting during work is not in the way when work gets longer or shorter", async () => {
  await act(async () => {
    saveCommitment(mockDb, { id: "meet", title: "Meeting", days: [], date: "2026-12-21", start: 840, end: 900 }, now);   // 14:00 – 15:00
    usePlan.getState().load();
  });
  await open(/^Work/);
  await type("Starts", "0730");
  expect(profile()).toMatchObject({ workStart: 500, workEnd: 1020 });
  await type("Ends", "2000");
  expect(profile()).toMatchObject({ workStart: 500, workEnd: 1080 });
  expect(screen.getByText("Stops at 18:00: Class on Mo")).toBeTruthy();
});

test("a class goes to the nearest free time when its new end is booked", async () => {
  await open(/^Class/);
  await open(/^Ends, 19:30/);
  const ruler = () => screen.getByRole("adjustable", { name: "Ends" });
  await fireEvent(ruler(), "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
  expect(classTime()).toEqual([1080, 1155]);
  await type("Starts", "1630");
  expect(classTime()).toEqual([1020, 1155]);   // work ends at 17:00
  expect(screen.getByText("Stops at 17:00: Work on Mo")).toBeTruthy();
});

test("work can end after midnight: bedtime moves with one tap, and the night then starts where work ends", async () => {
  const s = usePlan.getState();
  await act(async () => { s.removeCommitment("class"); s.updateProfile({ workDays: [2, 3], workStart: 1260, workEnd: 1320 }, ["sleep"], true); });
  await fireEvent.press(screen.getByRole("tab", { name: "Tuesday" }));
  await open(/^Work/);
  await type("Ends", "0100");
  expect(profile()).toMatchObject({ workStart: 1260, workEnd: 1380, sleep: 1380 });
  expect(screen.getByText("Stops at 23:00: Sleep on Tu We")).toBeTruthy();
  await type("Ends", "0900");                       // a second try that can't be: the way out stays
  expect(profile().workEnd).toBe(1380);
  await open(/^Move bedtime to 1:00/);
  expect(profile()).toMatchObject({ workStart: 1260, workEnd: 1500, sleep: 60, wake: 420 });
  expect(screen.getAllByText("21:00 – 1:00").length).toBeGreaterThan(0);
  expect(screen.queryByText(/^Stops at/)).toBeNull();
  await open(/^Sleep/);
  await type("Bedtime", "0030");
  expect(profile().sleep).toBe(60);
  expect(screen.getByText("Stops at 1:00: Work on Tu We")).toBeTruthy();
});

test("a time that already runs into the night offers the later bedtime beside the overlap", async () => {
  await act(async () => {
    saveCommitment(mockDb, { id: "bar", title: "Bar shift", days: [1], start: 1260, end: 1500 }, now);
    usePlan.getState().load();
  });
  expect(screen.getByText("Bar shift overlaps Sleep by 2 h")).toBeTruthy();
  await open(/^Move bedtime to 1:00/);
  expect(profile()).toMatchObject({ sleep: 60, wake: 420 });
  expect(screen.queryByText(/overlaps/)).toBeNull();
});

test("a day off names the day: nothing overlaps it, other times still change, and it can be removed (found on the phone, 24 Dec)", async () => {
  await act(async () => {
    saveCommitment(mockDb, { id: "off", title: "Day off", days: [], date: "2026-12-21", start: 0, end: 1440 }, now);
    usePlan.getState().load();
  });
  expect(screen.getByTestId("middle").props.children).toBe("Day off");
  expect(screen.queryByText(/overlaps/)).toBeNull();
  expect(screen.getByText("All day · HALO plans nothing")).toBeTruthy();
  await act(async () => { usePlan.getState().saveFixed({ id: "class", title: "Class", days: [1], start: 1095, end: 1170 }, "class"); });
  expect(classTime()).toEqual([1095, 1170]);
  await open(/^Day off/);
  await open(/^Remove/);
  expect(usePlan.getState().commitments.some((x) => x.id === "off")).toBe(false);
  expect(screen.getByTestId("middle").props.children).not.toBe("Day off");
});

test("the free hours are what the ring leaves: a time past midnight counts as a whole on the day it starts", async () => {
  const middle = () => screen.getByTestId("middle").props.children as string;
  await act(async () => {
    const s = usePlan.getState();
    s.updateProfile({ sleep: 60, wake: 420 }, ["sleep"]);
    s.saveFixed({ id: "bar", title: "Bar shift", days: [1], start: 1260, end: 1500 });   // Monday 21:00 – 1:00
  });
  expect(middle()).toBe(fmtDur(24 * 60 - 6 * 60 - 60 - 8 * 60 - 90 - 4 * 60));   // sleep, gym, work, class, the whole shift
  await fireEvent.press(screen.getByRole("tab", { name: "Tuesday" }));
  expect(middle()).toBe(fmtDur(24 * 60 - 6 * 60 - 8 * 60 - 60));                 // sleep, work, the shift's last hour
});

test("the night gets longer only up to the last thing of the evening and the first of the morning", async () => {
  await open(/^Sleep/);
  await type("Bedtime", "1900");
  expect(profile().sleep).toBe(1170);
  expect(screen.getByText("Stops at 19:30: Class on Mo")).toBeTruthy();
  await type("Wake up", "0800");
  expect(profile().wake).toBe(440);
  await type("Bedtime", "2330");
  expect(profile().sleep).toBe(1410);
  expect(screen.queryByText(/^Stops at/)).toBeNull();
});
