/* The Add form from the first letter to the plan, with the real reader, planner and database. */
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { drizzle } from "drizzle-orm/sql-js";
import { SafeAreaProvider } from "react-native-safe-area-context";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

let mockDb: HaloDb;
jest.mock("../../db/client", () => ({ getDb: () => mockDb, initDb: async () => {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {}, notifyAllowed: async () => true }));
jest.mock("../../mascot/Halo", () => ({ Halo: () => null }));   // tested on his own; drawing every frame takes a minute here
/** what a swipe on the field does (the finger itself needs the phone) */
let mockSwipe: { enabled: boolean; onDeactivate: (e: { translationX: number; velocityX: number; canceled?: boolean }) => void };
jest.mock("react-native-gesture-handler", () => ({ GestureDetector: ({ children }: { children: unknown }) => children, usePanGesture: (on: typeof mockSwipe) => { mockSwipe = on; } }));
// these two need the phone's gestures; of a time row only the box to type in is left
jest.mock("../TimeScrubber", () => {
  const { Text: Label } = jest.requireActual("react-native"), { TimeInput } = jest.requireActual("../TimeInput");
  return { TimeField: ({ label, value, onChange }: { label: string; value: number; onChange: (m: number, how: string) => void }) => (
    <><Label nativeID={label}>{label}</Label><TimeInput label={label} labelId={label} value={value} onTime={onChange} /></>
  ) };
});
jest.mock("../BottomBar", () => ({ LessonBar: () => null, sayVoiceProblem: () => {} }));

import { getMeta, listCommitments, listTasks, setMeta } from "../../db/repo";
import { addDays, startOfDay } from "../../engine/time";
import { travelTo } from "../../state/clock";
import { usePlan } from "../../state/store";
import { AddForm } from "../AddForm";
import { ThemeProvider } from "../ThemeProvider";

const now = new Date(2026, 11, 22, 14).getTime();   // Tuesday
const day = (n: number) => addDays(startOfDay(now), n);
const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

let SQL: SqlJsStatic;
let done: jest.Mock;
beforeAll(async () => { SQL = await initSqlJs(); });
beforeEach(() => {
  jest.useFakeTimers({ now });
  travelTo(now);
  mockDb = drizzle(new SQL.Database(), { schema }) as unknown as HaloDb;
  migrate(mockDb);
  setMeta(mockDb, "welcome", "done");
  setMeta(mockDb, "greyTip", "3");   // he has said what the grey words are for
  usePlan.getState().load();
  done = jest.fn();
});
afterEach(() => { jest.useRealTimers(); });

const open = async (props: Partial<Parameters<typeof AddForm>[0]> = {}) => {
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><AddForm onDone={done} {...props} /></ThemeProvider></SafeAreaProvider>);
};
/** the words in the field (they are marked pieces of text inside it) */
type Node = { children: (Node | string)[] };
const words = (n: Node | string): string => (typeof n === "string" ? n : n.children.map(words).join(""));
const said = () => words(screen.getByTestId("add-field") as unknown as Node);
const type = async (t: string) => { await fireEvent.changeText(screen.getByTestId("add-field"), t); await later(500); };
const tap = async (name: string | RegExp) => { await fireEvent.press(screen.getByRole("button", { name })); await later(50); };
/** the sentence with the grey words behind it, or null when there are none */
const HIDDEN = { includeHiddenElements: true };   // screen readers get the button, not the drawing
const grey = () => { const n = screen.queryByTestId("grey-words", HIDDEN); return n && words(n as unknown as Node).replace(/\u00a0/g, " ").replace(/ →$/, ""); };
const tapGrey = async () => {
  await fireEvent(screen.getByTestId("grey-words", HIDDEN), "textLayout", { nativeEvent: { lines: [{ text: grey(), x: 0, y: 0, width: 260, height: 24 }] } });
  await tap(/^Add "/);
};
const asks = (line: string) => expect(screen.getAllByLabelText(line).length).toBeGreaterThan(0);
const box = (name: RegExp) => screen.getByRole("button", { name });

test("one question at a time, every answer tapped, and the words end up in the sentence", async () => {
  await open();
  await type("Finish report");
  asks("When is it due?");
  await tap("Fri");
  asks("How long will it take in total?");
  await tap("3 h");
  asks("Got it. I'll find the time.");
  expect(box(/^What: Finish report/)).toBeTruthy();
  expect(box(/^By when: Fri 25 Dec/)).toBeTruthy();
  expect(box(/^How long: 3 h/)).toBeTruthy();
  await tap("Plan it");
  const [t] = listTasks(mockDb);
  expect(t).toMatchObject({ title: "Finish report", source: "Finish report by Friday, about 3 hours", estimate: 180, effortSource: "words" });
  expect(startOfDay(t.deadline)).toBe(day(3));
  expect(done).toHaveBeenCalledWith(t.id);
  // a length they picked is remembered for the next task like it
  expect(getMeta(mockDb, "learned")).toContain("180");
});

test("all in one sentence works as before, and nothing is asked", async () => {
  await open();
  await type("Client proposal by Friday 5pm, about 5 hours, urgent");
  asks("Urgent, got it. Its sessions never get moved later.");
  await tap("Plan it");
  expect(listTasks(mockDb)[0]).toMatchObject({ title: "Client proposal", estimate: 300, urgent: true, deadline: new Date(2026, 11, 25, 17).getTime() });
});

test("the name is shown whole, however long it is", async () => {
  await open();
  await type("Prepare slides for the marketing meeting by Friday, 3 hours");
  expect(within(box(/^What:/)).getByText("Prepare slides for the marketing meeting").props.numberOfLines).toBeUndefined();
});

test("a tap on What fixes the name in its box: it stays while they write on, and is what gets planned", async () => {
  await open();
  await type("Econ CT");
  await tap("What: Econ CT");
  const box = () => screen.getByLabelText("Name of the task");
  expect(box().props.value).toBe("Econ CT");
  await fireEvent.changeText(box(), "Economics class test ");
  await fireEvent(box(), "blur");
  await type("Econ CT Saturday 2h");   // a day and a length: about the same task
  expect(screen.getByRole("button", { name: "What: Economics class test" })).toBeOnTheScreen();
  await tap("Plan it");
  expect(listTasks(mockDb)[0]).toMatchObject({ title: "Economics class test", estimate: 120 });
});

test("a name left empty goes back to the one he read, and another sentence starts with its own", async () => {
  await open();
  await type("Econ CT Saturday 2h");
  await tap("What: Econ CT");
  await fireEvent.changeText(screen.getByLabelText("Name of the task"), " ");
  await fireEvent(screen.getByLabelText("Name of the task"), "blur");
  await tap("What: Econ CT");
  await fireEvent.changeText(screen.getByLabelText("Name of the task"), "Economics");
  await fireEvent(screen.getByLabelText("Name of the task"), "blur");
  await type("Call mum tomorrow");
  expect(screen.getByRole("button", { name: "What: Call mum" })).toBeOnTheScreen();
});

test("while a name is being typed he waits; Plan it too early only points at what is missing", async () => {
  await open();
  await fireEvent.changeText(screen.getByTestId("add-field"), "Finish");
  asks("What do you need to get done?");
  await later(500);
  asks("When is it due?");
  await tap("Plan it");
  expect(listTasks(mockDb)).toEqual([]);
  expect(done).not.toHaveBeenCalled();
  // his guess of the length is good enough
  await tap("Today");
  await tap("Plan it");
  expect(listTasks(mockDb)[0]).toMatchObject({ title: "Finish", effortSource: "guess" });
});

test("No deadline and Not sure count as answers, and typing on doesn't lose them", async () => {
  await open();
  await type("Learn guitar by Friday");
  await tap(/^By when/);
  await tap("No deadline");
  expect(said()).toBe("Learn guitar ");
  asks("How long do you want to learn in total?");
  await tap("Not sure");
  asks("I'll go with about 2\u00a0h then.");
  await type("Learn guitar chords");
  expect(box(/^By when: No deadline/)).toBeTruthy();
  await tap("Plan it");
  expect(listTasks(mockDb)[0]).toMatchObject({ title: "Learn guitar chords", open: true, effortSource: "guess" });
});

test("a day tapped by mistake can be changed, and the sentence follows", async () => {
  await open();
  await type("Call the bank tomorrow, 30 minutes");
  await tap(/^By when/);
  asks("When is it due?");
  await tap("Thu");
  expect(said()).toBe("Call the bank by Thursday, 30 minutes");
  expect(box(/^By when: Thu 24 Dec/)).toBeTruthy();
});

test("a date he isn't sure about is asked, never planned silently", async () => {
  await open();
  await type("Finish report next week, 2 hours");
  asks("Please check the date. Did you mean Sun\u00a03\u00a0Jan?");
  await tap("Plan it");
  expect(listTasks(mockDb)).toEqual([]);
  await tap("Yes, Sun 3 Jan");
  await tap("Plan it");
  expect(startOfDay(listTasks(mockDb)[0].deadline)).toBe(new Date(2027, 0, 3).getTime());
});

test("a fixed time fills the boxes too, and is saved as one", async () => {
  await open();
  await type("Gym every Tuesday and Thursday 6pm to 7pm");
  asks("Got it. I'll plan around it.");
  expect(box(/^When: Tue, Thu/)).toBeTruthy();
  expect(box(/^Time: 6–7 PM/)).toBeTruthy();
  await tap("Save fixed time");
  expect(listCommitments(mockDb)[0]).toMatchObject({ title: "Gym", days: [2, 4], start: 1080, end: 1140 });
  expect(done).toHaveBeenCalledWith(null);
});

test.each([
  ["12h", "7:15", /^Time: 7:15–8:15 PM/, "9"], ["24h", "19:15", /^Time: 19:15 – 20:15/, "21"],
] as const)("the hours of a fixed time are typed in boxes, and a half-typed one counts when it is saved (%s)", async (clock, starts, shown, ends) => {
  usePlan.getState().setPref("clock", clock);
  await open();
  await type("Gym every Tuesday");
  await tap("Change the time");
  await fireEvent.changeText(screen.getByLabelText("Starts"), starts);
  expect(box(shown)).toBeTruthy();   // it keeps its length
  await fireEvent.changeText(screen.getByLabelText("Ends"), ends);
  await tap("Save fixed time");
  expect(listCommitments(mockDb)[0]).toMatchObject({ title: "Gym", days: [2], start: 1155, end: 1260 });
});

test("a fixed time from morning to afternoon says so in its box", async () => {
  await open();
  await type("Workshop every Saturday 9am to 1:30pm");
  expect(box(/^Time: 9 AM–1:30 PM/)).toBeTruthy();
});

test("hours past midnight are said, typed and saved like any others; HALO only asks whether bedtime moves for them", async () => {
  await open();
  await type("Work every weekday 9pm to 1am");
  asks("Got it. I'll plan around it.");
  expect(box(/^Time: 9 PM–1 AM/)).toBeTruthy();
  await type("Work every weekday");
  await tap("Change the time");
  await fireEvent.changeText(screen.getByLabelText("Starts"), "9:00");
  await fireEvent(screen.getByLabelText("Starts"), "blur");
  await fireEvent.changeText(screen.getByLabelText("Ends"), "1:00");
  await tap("Save fixed time");
  expect(listCommitments(mockDb)[0]).toMatchObject({ title: "Work", days: [1, 2, 3, 4, 5], start: 1260, end: 1500 });
  const { halo, answer } = usePlan.getState();
  expect(halo).toMatchObject({ text: "Got it. Work runs past your bedtime, 11:00\u00a0PM. Do you sleep later?" });
  const [move, leave] = halo!.ask!.options;
  expect([move.label, leave.label]).toEqual(["Sleep from 1:00\u00a0AM to 9:00\u00a0AM", "Leave it"]);
  await act(async () => { answer(halo!.ask!, move); });
  expect(usePlan.getState()).toMatchObject({ profile: { sleep: 60, wake: 540 }, halo: { text: "Got it. You sleep from 1:00\u00a0AM to 9:00\u00a0AM now." } });
  expect(usePlan.getState().profile!.assumed).not.toContain("sleep");
});

test("a due time is typed too, and midnight is the end of that day", async () => {
  await open();
  await type("Finish report by Friday, 3 hours");
  await tap(/^By when/);
  await tap(/^Due time/); await tap("Type the time");
  await fireEvent.changeText(screen.getByLabelText("Due time"), "5:30");
  await tap("OK");
  expect(box(/^By when: Fri 25 Dec, By 5:30 PM/)).toBeTruthy();
  await tap(/^Due time/); await tap("Type the time");
  await fireEvent.changeText(screen.getByLabelText("Due time"), "12:00");
  await tap("Due time, PM");   // 12:00 AM
  await tap("OK");
  await tap("Plan it");
  expect(listTasks(mockDb)[0].deadline).toBe(new Date(2026, 11, 25, 23, 59).getTime());
});

test("any other day is picked on the calendar and written into the sentence", async () => {
  await open();
  await type("Finish report");
  await tap("Pick a date");
  await tap("Next month"); await tap("Tue 5 Jan"); await tap("OK");
  expect(said()).toBe("Finish report by 5 Jan ");
  expect(box(/^By when: Tue 5 Jan/)).toBeTruthy();
});

test("a sentence that changes the plan shows what will happen instead of the boxes", async () => {
  await open();
  await type("can't work Sunday");
  asks("Here's what that changes.");
  expect(screen.queryByRole("button", { name: /^By when/ })).toBeNull();
});

test("how the sentence could go on stands in grey behind it, and a tap writes it", async () => {
  await open();
  await type("Project report");
  expect(grey()).toBe("Project report by Saturday");
  expect(said()).toBe("Project report");   // not theirs until they take it
  await tapGrey();
  expect(said()).toBe("Project report by Saturday ");
  expect(box(/^By when: Sat 26 Dec/)).toBeTruthy();
  expect(grey()).toBe("Project report by Saturday about 4 hours");
  await tapGrey();
  asks("Got it. I'll find the time.");
  expect(grey()).toBeNull();
  await tap("Plan it");
  expect(listTasks(mockDb)[0]).toMatchObject({ title: "Project report", estimate: 240, effortSource: "words" });
  expect(startOfDay(listTasks(mockDb)[0].deadline)).toBe(day(4));
});

test("a swipe to the right writes the grey words too; a short one lets them back", async () => {
  const swipe = async (translationX: number, velocityX = 0) => { await act(async () => mockSwipe.onDeactivate({ translationX, velocityX })); await later(50); };
  await open();
  expect(mockSwipe.enabled).toBe(false);
  await type("Project report");
  expect(mockSwipe.enabled).toBe(true);
  await swipe(30);
  expect(said()).toBe("Project report");
  await swipe(30, 900);   // a flick
  expect(said()).toBe("Project report by Saturday ");
  await swipe(70);
  expect(said()).toBe("Project report by Saturday about 4 hours ");
  expect(mockSwipe.enabled).toBe(false);
});

test("the grey words wait for a pause, stay while the same letters are typed, and go when it says something else", async () => {
  await open();
  await fireEvent.changeText(screen.getByTestId("add-field"), "Project report");
  expect(grey()).toBeNull();
  await later(500);
  await fireEvent.changeText(screen.getByTestId("add-field"), "Project report by Sa");
  expect(grey()).toBe("Project report by Saturday");
  await fireEvent.changeText(screen.getByTestId("add-field"), "Project report by M");
  expect(grey()).toBeNull();
  await later(500);
  expect(grey()).toBe("Project report by Monday");
  // back to fewer letters: the same words are offered again after a pause
  await type("Project");
  expect(grey()).toBe("Project by Friday");
  await type("");
  expect(grey()).toBeNull();
});

test("nothing grey behind a sentence that changes the plan, or one that says it all", async () => {
  await open();
  await type("can't work Sunday");
  expect(grey()).toBeNull();
  await type("Client proposal by Friday 5pm, about 5 hours");
  expect(grey()).toBeNull();
});

test("HALO says what the grey words are for, until one was tapped or three times at most", async () => {
  setMeta(mockDb, "greyTip", "1");
  await open();
  await type("Project report");
  asks("When is it due? Swipe right to add the grey words.");
  expect(getMeta(mockDb, "greyTip")).toBe("2");
  await tapGrey();
  expect(getMeta(mockDb, "greyTip")).toBe("3");
  await type("Client proposal");
  asks("When is it due?");
  expect(grey()).toBe("Client proposal by Saturday");
});

test("when it doesn't all fit, only the answer to Plan it is left: the task can't be added twice", async () => {
  await open();
  await type("Write the grant report by Thursday, 16 hours");
  await tap("Plan it");
  expect(listTasks(mockDb)).toHaveLength(1);
  expect(screen.queryByTestId("add-field")).toBeNull();
  expect(screen.queryByRole("button", { name: "Plan it" })).toBeNull();
  expect(done).not.toHaveBeenCalled();
});

test("a rest day that isn't enough by itself still helps: the card goes on with what is left", async () => {
  usePlan.getState().updateProfile({ restDays: [5] }, ["restDays"]);
  await open();
  await type("Write the grant report by Saturday, 38 hours");
  await tap("Plan it");
  const use = async (name: RegExp) => { await fireEvent.press(screen.getByRole("radio", { name })); await tap("Use this option"); };
  await use(/^Work 4\sh on Friday/);
  expect(done).not.toHaveBeenCalled();
  expect(screen.getByText(/^That helps\. .* still needs/)).toBeTruthy();
  expect(screen.queryByRole("radio", { name: /on Friday/ })).toBeNull();
  const left = /still needs (.*) by/.exec(words(screen.getByText(/^That helps/) as unknown as Node))![1].replace(/\u00a0/g, " ");
  await use(/^Plan what fits for now/);
  expect(done).toHaveBeenCalledTimes(1);
  expect(usePlan.getState().halo!.text.replace(/\u00a0/g, " ")).toContain(left);
});

const mine = () => usePlan.getState().mine.map(({ title, at, lead }) => [title, new Date(at).toString().slice(0, 21), lead]);

test("'Remind me to …' sets a reminder, not a task: a name, a day and a time", async () => {
  await open();
  await type("Remind me to call the bank on 27th dec 11am");
  asks("I'll remind you Sun\u00a027\u00a0Dec at 11\u00a0AM.");
  expect(box(/^What: Call the bank/)).toBeTruthy();
  expect(box(/^Day: Sun 27 Dec/)).toBeTruthy();
  expect(box(/^Time: 11:00/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Urgent" })).toBeNull();
  await tap("15 min before");
  await tap("Set reminder");
  expect(done).toHaveBeenCalledWith(null);
  expect([mine(), listTasks(mockDb), usePlan.getState().sessions]).toEqual([[["Call the bank", "Sun Dec 27 2026 11:00", 15]], [], []]);
});

test("somewhere to be: an hour before is offered first", async () => {
  await open();
  await type("Remind me to attend my UGA on 27th dec 11am");
  asks("I'll remind you Sun\u00a027\u00a0Dec at 10\u00a0AM. That's 1 h before.");
  await tap("Set reminder");
  expect(mine()).toEqual([["Attend my UGA", "Sun Dec 27 2026 11:00", 60]]);
});

test("any task can be made a reminder with the button; without a time he asks for one, and only offers times still to come", async () => {
  await open();
  await type("Water the plants today");
  await tap("Set as a reminder");
  asks("What time is the reminder for?");
  expect(screen.queryByRole("button", { name: "12\u00a0PM" })).toBeNull();   // it is 2 PM
  await tap("Set reminder");
  expect(mine()).toEqual([]);   // no time yet
  await tap("6\u00a0PM");
  await tap("Set reminder");
  expect(mine()).toEqual([["Water the plants", "Tue Dec 22 2026 18:00", 0]]);
  expect(listTasks(mockDb)).toEqual([]);
});

test("a reminder without a day is for today; another day can still be tapped", async () => {
  await open();
  await type("Remind me to bring back my jacket");
  asks("What time is the reminder for?");
  expect(box(/^Day: Today/)).toBeTruthy();
  await tap("6\u00a0PM");
  asks("I'll remind you today at 6\u00a0PM.");
  await tap(/^Day: Today/);
  await tap("Tomorrow");
  await tap("Set reminder");
  expect(mine()).toEqual([["Bring back my jacket", "Wed Dec 23 2026 18:00", 0]]);
});

test("a spoken time and no day: nothing left to ask", async () => {
  await open();
  await type("Remind me to bring back my jacket at 3 P.M");
  asks("I'll remind you today at 3\u00a0PM.");
  await tap("Set reminder");
  expect(mine()).toEqual([["Bring back my jacket", "Tue Dec 22 2026 15:00", 0]]);
});

test("a task without a day is still asked about", async () => {
  await open();
  await type("Bring back my jacket");
  expect(screen.queryByRole("button", { name: /^Day: Today|^Due: Today/ })).toBeNull();
  await tap("Plan it");
  expect(listTasks(mockDb)).toEqual([]);
});

test("the button can be turned off again: then it is a task like any other", async () => {
  await open();
  await type("Remind me to water the plants tomorrow at 9am");
  await tap("Set as a reminder");
  asks("How long will it take in total?");
  await tap("Plan it");
  expect([mine(), listTasks(mockDb).map((t) => t.title)]).toEqual([[], ["Water the plants"]]);
});
