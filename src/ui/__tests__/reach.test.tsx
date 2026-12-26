/* Controls near the middle of the screen: where they wait, and what the keyboard does to them. */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Keyboard, Platform, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

jest.mock("expo-router", () => ({ router: { back: () => {} } }));

import { useNearMiddle, waitsAt } from "../reach";
import { TallPage } from "../TallPage";
import { inTwo, TallTitle } from "../TallTitle";
import { ThemeProvider } from "../ThemeProvider";

const metrics = { frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

describe("where the controls wait", () => {
  const page = { top: 30, lead: 79, pad: 32 };   // the first task page on a 360 x 780 phone
  test("the field stands 40% down the screen when there is room", () => {
    const down = waitsAt(780, page, { view: 634, y: 24, h: 352 });
    expect(page.top + 24 + page.lead + down).toBeCloseTo(780 * 0.4);
  });
  test("never lower than the page has room for: what opens in them pushes them up, not off the screen", () => {
    const tall = { view: 634, y: 24, h: 500 };
    const down = waitsAt(780, page, tall);
    expect(tall.y + down + tall.h + page.pad).toBe(tall.view);
    expect(waitsAt(780, page, { view: 634, y: 24, h: 700 })).toBe(0);
  });
  test("a small phone gives less", () => {
    expect(waitsAt(640, { ...page, top: 24 }, { view: 520, y: 24, h: 352 })).toBe(112);
  });
});

test("the spare room is taken once: what opens later never moves what is under the finger", async () => {
  jest.useFakeTimers();
  await render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><TallTitle title="When do you sleep?" above={100} /></ThemeProvider></SafeAreaProvider>);
  const room = () => screen.getByText("When do you sleep?").parent!.parent!;
  const layout = (height: number) => fireEvent(room(), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } });
  await layout(140);
  await act(async () => { jest.advanceTimersByTime(700); });
  expect(room()).toHaveStyle({ minHeight: 140 });
  await layout(90);
  expect(room()).toHaveStyle({ minHeight: 140 });
  jest.useRealTimers();
});

test("a question is said big, and what comes after it is the line under it", () => {
  expect(inTwo("When do you usually sleep? I won't plan anything then.")).toEqual(["When do you usually sleep?", "I won't plan anything then."]);
  expect(inTwo("How long will it take?")).toEqual(["How long will it take?"]);
});

describe("the keyboard", () => {
  const on: Record<string, () => void> = {};
  let visible = false;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Keyboard, "addListener").mockImplementation(((name: string, fn: () => void) => { on[name] = fn; return { remove: () => { delete on[name]; } }; }) as never);
    jest.spyOn(Keyboard, "isVisible").mockImplementation(() => visible);
  });
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

  function Page({ typing = false }: { typing?: boolean }) {
    const p = useNearMiddle({ top: 30, lead: 79, pad: 32, first: { view: 634, y: 24, h: 352 }, typing });
    return <Text>{p.typing ? "up" : "waits"}{p.titled ? ", title" : ""}</Text>;
  }
  const key = async (name: string, shows: boolean, wait = 0) => { visible = shows; await act(async () => { on[name](); jest.advanceTimersByTime(wait); }); };

  test("it moves them up, takes the title away, and brings both back when it closes", async () => {
    await render(<Page />);
    expect(screen.getByText("waits, title")).toBeTruthy();
    await key("keyboardDidShow", true);
    expect(screen.getByText("up")).toBeTruthy();
    await key("keyboardDidHide", false, 130);
    expect(screen.getByText("waits, title")).toBeTruthy();
  });
  test("going from letters to digits closes and opens it: nothing moves", async () => {
    await render(<Page typing />);
    expect(screen.getByText("up")).toBeTruthy();
    await key("keyboardDidHide", false, 40);
    await key("keyboardDidShow", true, 200);
    expect(screen.getByText("up")).toBeTruthy();
  });
  test("a browser has no keyboard over the page: they wait near the middle from the start", async () => {
    const os = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    await render(<Page typing />);
    expect(screen.getByText("waits, title")).toBeTruthy();
    Object.defineProperty(Platform, "OS", { value: os, configurable: true });
  });
});

test("a tab has its name big like every page, and nothing to go back to", async () => {
  const show = (tab: boolean) => render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><TallPage title="This week" sub="4 h planned" tab={tab}><Text>days</Text></TallPage></ThemeProvider></SafeAreaProvider>);
  const page = await show(false);
  expect(screen.getByRole("button", { name: "Back" })).toBeOnTheScreen();
  await page.unmount();
  await show(true);
  expect(screen.getByRole("header", { name: "This week" })).toBeOnTheScreen();
  expect(screen.getByText("4 h planned")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
});
