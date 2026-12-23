/*
  The add sheet that the Quick add widget opens. From the widget's microphone it opens already listening, and it must
  wait for the person's first words. The recogniser is a stand-in: its events are sent by hand.
  Often HALO itself isn't running then, so the sheet has to hand the new plan to the widgets too.
*/
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { drizzle } from "drizzle-orm/sql-js";
import initSqlJs from "sql.js";
import type { VoiceEvents } from "../../ai/voice";
import { migrate } from "../../db/migrations";
import * as schema from "../../db/schema";
import type { HaloDb } from "../../db/types";

type Heard = { ev: VoiceEvents; stop: jest.Mock; abort: jest.Mock };
const mockVoice = { sessions: [] as Heard[] };
jest.mock("../../ai/voice", () => ({
  ...jest.requireActual("../../ai/voice"),
  startListening: async (ev: VoiceEvents) => {
    const s = { ev, stop: jest.fn(() => ev.onEnd()), abort: jest.fn(() => ev.onEnd()) };
    mockVoice.sessions.push(s);
    return { stop: s.stop, abort: s.abort };
  },
}));
jest.mock("@expo-google-fonts/plus-jakarta-sans", () => ({ useFonts: () => [true] }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context/jest/mock").default,
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),   // a phone with a navigation bar
}));
const mockDb: { db: HaloDb | null; broken: boolean } = { db: null, broken: false };
jest.mock("../../db/client", () => ({ getDb: () => mockDb.db, initDb: async () => { if (mockDb.broken) throw new Error("no database"); } }));
/** every picture of the day that went to the widgets */
const mockSent: WidgetSnapshot[] = [];
jest.mock("../../../modules/halo-live", () => ({
  ...jest.requireActual("../../../modules/halo-live"), widgetsSupported: true, setWidgets: (snap: WidgetSnapshot) => { mockSent.push(snap); },
}));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));

/* eslint-disable import/first */
import { Keyboard, type KeyboardEvent } from "react-native";
import * as copy from "../../copy";
import { setMeta } from "../../db/repo";
import { travelTo } from "../../state/clock";
import type { WidgetSnapshot } from "../../state/widgets";
import { QuickAddRoot } from "../QuickAddRoot";

const W = copy.widgets;
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const heading = (name: string) => screen.queryByRole("header", { name });
const open = async (mode: string) => { await render(<QuickAddRoot mode={mode} />); await later(50); };

beforeEach(() => { jest.useFakeTimers(); mockVoice.sessions = []; mockSent.length = 0; mockDb.db = null; mockDb.broken = false; });
afterEach(() => { jest.useRealTimers(); });

test("from the widget's microphone it listens at once, and waits for the first words", async () => {
  await open("voice");
  expect(screen.queryByText(W.notHeard)).toBeNull();
  expect(heading(W.getReady)).toBeTruthy();
  await act(async () => mockVoice.sessions[0].ev.onReady!());
  expect(heading(W.listening)).toBeTruthy();
  await later(8_000);   // thinking about what to say
  expect(heading(W.listening)).toBeTruthy();
  await act(async () => mockVoice.sessions[0].ev.onText("Essay by", false));
  expect(screen.getByText("Essay by")).toBeTruthy();
});

test("only after a long silence it says that nothing was heard, and offers typing", async () => {
  await open("voice");
  await act(async () => mockVoice.sessions[0].ev.onReady!());
  await later(12_500);
  expect(heading(W.sheetTitle)).toBeTruthy();
  expect(screen.getByText(W.notHeard)).toBeTruthy();
  expect(mockVoice.sessions[0].stop).toHaveBeenCalled();   // the microphone is off again
});

test("opened to type, it doesn't listen until its own microphone is tapped", async () => {
  await open("type");
  expect(heading(W.sheetTitle)).toBeTruthy();
  expect(screen.queryByText(W.notHeard)).toBeNull();
  expect(mockVoice.sessions).toHaveLength(0);
  await fireEvent.press(screen.getByRole("button", { name: W.byVoice }));
  await later(50);
  expect(mockVoice.sessions).toHaveLength(1);
  expect(heading(W.getReady)).toBeTruthy();
});

test("the keyboard covers none of its buttons: Android gives its height without the navigation bar", async () => {
  const on = jest.spyOn(Keyboard, "addListener");
  await open("type");
  const shown = on.mock.calls.find(([name]) => name === "keyboardDidShow")![1];
  await act(async () => shown({ endCoordinates: { height: 300 } } as KeyboardEvent));
  expect(JSON.stringify(screen.toJSON())).toContain('"paddingBottom":344');   // 300 + 24 for the bar + 20 of air
  on.mockRestore();
});

describe("with HALO closed", () => {
  const onWidgets = () => mockSent.at(-1)?.s.map((x) => x.title);

  test("a task added here shows on the widgets at once, and leaves them again with Undo", async () => {
    const now = new Date(2026, 11, 22, 14).getTime();
    jest.setSystemTime(now);
    travelTo(now);
    const db = drizzle(new (await initSqlJs()).Database(), { schema }) as unknown as HaloDb;
    migrate(db);
    setMeta(db, "welcome", "done");
    mockDb.db = db;
    await open("type");
    expect(onWidgets()).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText(W.sheetTitle), "Buy milk by tomorrow, 1 hour");
    await fireEvent.press(screen.getByRole("button", { name: W.add }));
    expect(heading(W.planned)).toBeTruthy();
    expect(onWidgets()).toEqual(["Buy milk"]);
    await fireEvent.press(screen.getByRole("button", { name: W.undo }));
    expect(onWidgets()).toEqual([]);
  });

  test("when the plan can't be opened, the widgets keep what they have", async () => {
    mockDb.broken = true;
    await open("type");
    expect(heading(W.sheetTitle)).toBeTruthy();
    expect(mockSent).toEqual([]);
  });
});
