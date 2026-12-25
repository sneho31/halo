/* A due date changed in the evening, with sessions from earlier today that nobody marked: "Did you do these sessions?" */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { drizzle } from "drizzle-orm/sql-js";
import { router } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import initSqlJs from "sql.js";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb, mockId = "";
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true }, useLocalSearchParams: () => ({ id: mockId }) }));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));

import { parseTask } from "../../ai/ruleParser";
import MissedSheet from "../../app/missed/[id]";
import { listSessions, listTasks, loadPlanInput, setMeta } from "../../db/repo";
import { isActive } from "../../engine/planner";
import { problems } from "../../engine/testing/invariants";
import { addDays, atMinutes, MIN, startOfDay } from "../../engine/time";
import { travelTo } from "../../state/clock";
import { missedFor, usePlan } from "../../state/store";
import { ThemeProvider } from "../ThemeProvider";

const morning = new Date(2026, 11, 25, 8).getTime(), evening = new Date(2026, 11, 25, 19).getTime();   // Friday
const tuesday = atMinutes(addDays(startOfDay(morning), 4), 1439);
const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const st = () => usePlan.getState();
const ses = () => listSessions(mockDb).filter((s) => s.taskId === mockId);
const len = (l: { start: number; end: number }[]) => l.reduce((a, s) => a + (s.end - s.start) / MIN, 0);
const ahead = () => ses().filter((s) => isActive(s) && s.start >= evening);
const at = (ms: number) => { jest.spyOn(Date, "now").mockReturnValue(ms); travelTo(ms); st().load(); };
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const show = () => render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><MissedSheet /></ThemeProvider></SafeAreaProvider>);

let missed: ReturnType<typeof ses>;
beforeEach(async () => {
  jest.clearAllMocks();
  mockDb = drizzle(new (await initSqlJs()).Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  usePlan.setState({ missedAsk: null, missedSeen: [], focusRun: null });
  at(morning);
  const text = "AI CT today 2 hours";
  mockId = st().plan(parseTask(text, morning), text)!.taskId!;
  at(evening);
  missed = ses();
  expect(missed.length).toBeGreaterThan(1);
  expect(missed.every((s) => s.end <= evening && isActive(s))).toBe(true);
});
afterEach(() => { jest.restoreAllMocks(); });

const newDue = () => st().editTask(mockId, { deadline: tuesday, open: false });

test("a new due date asks once; the sessions stay folded, and moving them plans all of the work again", async () => {
  newDue();
  expect(st().missedAsk).toBe(mockId);
  expect(ahead()).toEqual([]);   // nothing moves before the answer
  await show();
  expect(screen.getByText("Did you do these sessions?")).toBeOnTheScreen();
  expect(screen.queryByText(/–/)).toBeNull();
  await press("See the sessions");
  expect(screen.getAllByText(/–/)).toHaveLength(missed.length);
  await press("No, move them");
  expect(len(ahead())).toBe(len(missed));
  expect(ahead().every((s) => s.end <= tuesday)).toBe(true);
  expect(st().halo?.text).toMatch(new RegExp(`^Done\\. I moved ${missed.length} sessions\\. The next one is `));
  expect(router.back).toHaveBeenCalled();
  expect(problems(loadPlanInput(mockDb, evening), listSessions(mockDb))).toEqual([]);
  st().undo();
  expect(ahead()).toEqual([]);
});

test("all done: they count as progress and nothing is planned again", async () => {
  newDue();
  await show();
  await press("Yes, I did them all");
  expect(ses().every((s) => s.state === "done")).toBe(true);
  expect(listTasks(mockDb)[0].doneMin).toBe(len(missed));
  expect(ahead()).toEqual([]);
});

test("some done: the ticked ones count, the rest moves", async () => {
  newDue();
  await show();
  await press("I did some of them");
  await fireEvent.press(screen.getAllByRole("checkbox")[0]);
  await press("Save");
  expect(ses().find((s) => s.id === missed[0].id)?.state).toBe("done");
  expect(len(ahead())).toBe(len(missed.slice(1)));
  expect(st().halo?.text).toBe(`Done. I marked 1 done and moved\u00a0${missed.length - 1}.`);
});

test("no question when they are marked, when only the name changes, or when it was closed before", () => {
  st().editTask(mockId, { title: "AI class test" });
  expect(st().missedAsk).toBeNull();
  newDue();
  usePlan.setState({ missedAsk: null });   // asked, and closed
  st().editTask(mockId, { deadline: addDays(tuesday, 1), open: false });
  expect(st().missedAsk).toBeNull();
  usePlan.setState({ missedSeen: [] });
  for (const s of missed) st().finishSession(s.id, true);
  newDue();
  expect(st().missedAsk).toBeNull();
});

test("a session under the focus timer is not asked about", () => {
  const s = { ...st(), focusRun: { sessionId: missed[0].id } as never };
  expect(missedFor(s, mockId).map((x) => x.id)).toEqual(missed.slice(1).map((x) => x.id));
});

test("work that doesn't fit before the new date goes on to \"This doesn't fit yet\"", async () => {
  jest.useFakeTimers({ doNotFake: ["Date"] });
  st().editTask(mockId, { deadline: atMinutes(startOfDay(evening), 20 * 60), open: false });
  await show();
  await press("No, move them");
  await jest.advanceTimersByTimeAsync(400);
  expect(router.push).toHaveBeenCalledWith({ pathname: "/fit/[id]", params: { id: mockId } });
  jest.useRealTimers();
});
