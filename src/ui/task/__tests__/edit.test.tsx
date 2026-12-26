/* Editing a task on its page: the due date and time are picked (or typed in the same popup), the length is typed, with the real planner and database. */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { drizzle } from "drizzle-orm/sql-js";
import { SafeAreaProvider } from "react-native-safe-area-context";
import initSqlJs from "sql.js";
import { migrate } from "../../../db/migrations";
import * as schema from "../../../db/schema";
import type { HaloDb } from "../../../db/types";

let mockDb: HaloDb;
jest.mock("../../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => ({ id: mockId }) }));
jest.mock("../../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));
jest.mock("../../../mascot/Halo", () => ({ Halo: () => null }));

import { parseTask } from "../../../ai/ruleParser";
import TaskRoute from "../../../app/task/[id]";
import { listTasks, setMeta } from "../../../db/repo";
import { fmtDayDate, fmtTime } from "../../../engine/time";
import { travelTo } from "../../../state/clock";
import { usePlan } from "../../../state/store";
import { ThemeProvider } from "../../ThemeProvider";

let mockId = "";
const now = new Date(2026, 11, 24, 12).getTime();   // Thursday
const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const task = () => listTasks(mockDb)[0];
const due = () => `${fmtDayDate(task().deadline)} ${fmtTime(task().deadline)}`;
const typeIn = async (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  await fireEvent.changeText(field, text);
  await fireEvent(field, "blur");
};
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const typeDate = async (text: string) => { await press(/^Due date/); await press("Type the date"); await fireEvent.changeText(screen.getByLabelText("Due date"), text); await press("OK"); };

beforeEach(async () => {
  jest.spyOn(Date, "now").mockReturnValue(now);   // loading the plan goes back to the phone's clock
  travelTo(now);
  mockDb = drizzle(new (await initSqlJs()).Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  usePlan.getState().load();
  usePlan.getState().setPref("clock", "24h");
  const text = "Econ CT Saturday 3h";
  mockId = usePlan.getState().plan(parseTask(text, now), text)!.taskId!;
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><TaskRoute /></ThemeProvider></SafeAreaProvider>);
  await fireEvent.press(screen.getByRole("button", { name: "Edit task" }));
});

afterEach(() => { jest.restoreAllMocks(); });

test("any date can be typed; it keeps the time of day", async () => {
  await typeDate("15 jan");
  expect(due()).toBe("Fri 15 Jan 23:59");
  expect(screen.getByRole("button", { name: "Due date, Fri 15 Jan" })).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "OK" })).toBeNull();
});

test("a day is tapped in the calendar; days that are over can't be, and Cancel changes nothing", async () => {
  await press(/^Due date/);
  expect(screen.getByRole("button", { name: "Wed 23 Dec" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Previous month" })).toBeDisabled();
  await press("Wed 30 Dec");
  await press("Cancel");
  expect(due()).toBe("Sat 26 Dec 23:59");
  await press(/^Due date/);
  await press("Next month");
  await press("Tue 5 Jan");
  await press("OK");
  expect(due()).toBe("Tue 5 Jan 23:59");
});

test("a date that can't be read, or is over, changes nothing and says so", async () => {
  await typeDate("blah");
  expect(screen.getByText(/I can't read that date/)).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Due date"), "20 dec");
  await press("OK");
  expect(screen.getByText("That date has passed.")).toBeOnTheScreen();
  expect(due()).toBe("Sat 26 Dec 23:59");
  await fireEvent.changeText(screen.getByLabelText("Due date"), "28 dec 5pm");
  await press("OK");
  expect(due()).toBe("Mon 28 Dec 17:00");
});

test("the time: the hour and then the minutes on the clock, or typed, but not one that is over", async () => {
  await press(/^Due time/);
  const touch = async (x: number, y: number) => { const e = { nativeEvent: { locationX: x, locationY: y } }; await fireEvent(screen.getByTestId("clock-face"), "responderGrant", e); await fireEvent(screen.getByTestId("clock-face"), "responderRelease", e); };
  await touch(132 - 0.55 * 132 * 0.5, 132 + 0.55 * 132 * 0.866);   // the inner ring at 7 o'clock: 19
  await touch(132, 250);   // the bottom: 30
  await press("OK");
  expect(due()).toBe("Sat 26 Dec 19:30");
  await press("Today");
  expect(due()).toBe("Thu 24 Dec 19:30");
  await press(/^Due time/);
  await press("Type the time");
  await fireEvent.changeText(screen.getByLabelText("Due time"), "09:00");
  expect(screen.getByText("That time has passed.")).toBeOnTheScreen();
  await press("OK");
  expect(due()).toBe("Thu 24 Dec 19:30");
  await fireEvent.changeText(screen.getByLabelText("Due time"), "17:30");
  await press("OK");
  expect(due()).toBe("Thu 24 Dec 17:30");
});

test("a length is typed in hours and minutes; an empty box counts as none, and never nothing at all", async () => {
  await typeIn("Minutes", "45");
  expect(task().estimate).toBe(225);
  await typeIn("Hours", "");
  expect(task().estimate).toBe(45);
  await typeIn("Minutes", "0");
  expect(task().estimate).toBe(45);
  expect(screen.getByLabelText("Minutes").props.value).toBe("45");
});

test("what is still being typed counts when the form is closed", async () => {
  await fireEvent.changeText(screen.getByLabelText("Hours"), "5");
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(task().estimate).toBe(300);
});

test("with no deadline there is no time to pick, and a date brings it back", async () => {
  await fireEvent.press(screen.getByRole("button", { name: "No deadline" }));
  expect(screen.queryByRole("button", { name: /^Due time/ })).toBeNull();
  await typeDate("28 dec");
  expect(task().open).toBeFalsy();
  expect(due()).toBe("Mon 28 Dec 23:59");
});
