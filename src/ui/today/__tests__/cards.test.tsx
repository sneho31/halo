/* Today's cards: everything with a name on it opens its own page. */
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (to: unknown) => mockPush(to) } }));
jest.mock("../../../db/client", () => ({ getDb: () => null, initDb: async () => {} }));
jest.mock("../../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));

/* eslint-disable import/first */
import { ThemeProvider } from "../../ThemeProvider";
import { buildDay } from "../model";
import { NowCard } from "../NowCard";
import { sampleDay } from "../sample";
import { Timeline } from "../Timeline";

const input = sampleDay(new Date(2026, 10, 30, 10, 0).getTime());
const long = "Write the whole report about the river project for the city council, with every number checked twice";
const metrics = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const show = (ui: ReactElement) => render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider>{ui}</ThemeProvider></SafeAreaProvider>);
const tap = async (name: RegExp) => { mockPush.mockClear(); await fireEvent.press(screen.getByRole("button", { name })); return mockPush.mock.calls[0]?.[0]; };
const task = (id: string, session: string) => ({ pathname: "/task/[id]", params: { id, session } });

test("a session opens its task, with that session's buttons open", async () => {
  await show(<Timeline parts={buildDay(input, input.now)} now={input.now} />);
  expect(await tap(/^Read chapter 4, /)).toEqual(task("reading", "s4"));
  expect(await tap(/^Reply to client emails, .*done$/)).toEqual(task("emails", "s1"));   // a finished one too
});

test("a card with several sessions: its name opens the task at the one running, a session opens at that one", async () => {
  await show(<Timeline parts={buildDay(input, input.now)} now={input.now} />);
  expect(await tap(/^Client proposal, 2 sessions/)).toEqual(task("proposal", "s2"));
  expect(await tap(/^Session 2 of 2/)).toEqual(task("proposal", "s3"));
});

test("a fixed time opens to be changed; the work hours open in Your day", async () => {
  await show(<Timeline parts={buildDay(input, input.now)} now={input.now} />);
  expect(await tap(/^Morning run, /)).toEqual({ pathname: "/fixed", params: { id: "run" } });
  expect(await tap(/^Work, /)).toEqual({ pathname: "/settings/[section]", params: { section: "fixed", pick: "work" } });
});

test("the big title opens the task, before and while its timer runs, and is never cut off", async () => {
  const session = input.sessions[2], t = { ...input.tasks[1], title: long };
  const open = jest.fn(), start = jest.fn();
  const live = { time: "24:10", caption: "left in this round", progress: 0.4, onOpen: () => {}, onPause: () => {}, onDone: () => {} };
  const view = await show(<NowCard session={session} task={t} label="Next · starts in 25 min" onOpen={open} onStart={start} />);
  await fireEvent.press(screen.getByRole("button", { name: /^Write the whole report/ }));
  expect([open.mock.calls.length, start.mock.calls.length]).toEqual([1, 0]);
  expect(screen.getByText(long).props.numberOfLines).toBeUndefined();
  await view.rerender(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><NowCard session={session} task={t} label="Focus · round 1 of 2" live={live} onOpen={open} /></ThemeProvider></SafeAreaProvider>);
  await fireEvent.press(screen.getByRole("button", { name: /^Write the whole report/ }));
  expect(open).toHaveBeenCalledTimes(2);
});

test("when a session's time has come but focus was never started, the button starts it; it leads back only while the timer runs", async () => {
  const session = input.sessions[2], t = input.tasks[1], start = jest.fn();
  const live = { time: "24:10", caption: "left in this round", progress: 0.4, onOpen: () => {}, onPause: () => {}, onDone: () => {} };
  const view = await show(<NowCard session={session} task={t} label="Now" onStart={start} />);
  expect(screen.queryByRole("button", { name: "Back to focus" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Start focus" }));
  expect(start).toHaveBeenCalledTimes(1);
  await view.rerender(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><NowCard session={session} task={t} label="Now" live={live} /></ThemeProvider></SafeAreaProvider>);
  expect(screen.getByRole("button", { name: "Back to focus" })).toBeTruthy();
});
