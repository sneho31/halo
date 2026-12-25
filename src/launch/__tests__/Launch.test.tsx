import { act, cleanup, fireEvent, render, screen } from "@testing-library/react-native";
import * as SplashScreen from "expo-splash-screen";
import { usePlan } from "../../state/store";
import { Launch } from "../Launch";
import { HOLD, SLIDE } from "../scenes";
import { offerSheet, offerSpot, stage } from "../stage";

/**
 * Which moments the launch animations draw. A picture drawn before its clock is set shows as a flash of the
 * wrong moment on the phone, so every single one counts here.
 */
const mockMeta: Record<string, string> = {};
const mockStory: number[] = [];                                             // the first launch: the moments drawn
const mockWait: { t: number; u: number }[] = [];                            // the waiting HALO: the moments drawn, and how far his look down was
jest.mock("expo-splash-screen", () => {
  const fade = { duration: 400 };                                           // how the phone's own splash goes away (its default is 400 ms)
  return { fade, hideAsync: async () => {}, setOptions: (o: object) => { Object.assign(fade, o); } };
});
jest.mock("../../db/client", () => ({ getDb: () => ({}) }));
jest.mock("../../db/repo", () => ({
  ...jest.requireActual("../../db/repo"),
  getMeta: (_db: unknown, k: string) => mockMeta[k] ?? null,
  setMeta: (_db: unknown, k: string, v: string) => { mockMeta[k] = v; },
}));
jest.mock("../scenes", () => {
  const real = jest.requireActual("../scenes");
  return {
    ...real,
    firstScene: (t: number, ...rest: unknown[]) => { mockStory.push(t); return real.firstScene(t, ...rest); },
    waitScene: (t: number, u: number) => { mockWait.push({ t, u }); return real.waitScene(t, u); },
  };
});

/** where the page was, and how often he had been drawn by then */
const seen: { v: number; draws: number }[] = [];
const later = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

/** the app opens: it loads for a moment, then the launch plays for about ms */
async function open(welcome: "hello" | "done", played: boolean, ms: number) {
  usePlan.setState({ welcome });
  if (played) mockMeta.intro = "played"; else delete mockMeta.intro;
  const view = await render(<Launch ready={false} failed={false} />);
  await fireEvent(screen.root!, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 780 } } });
  await later(50);
  await view.rerender(<Launch ready failed={false} />);
  for (let t = 0; t < ms; t += 20) { await later(20); seen.push({ v: stage.slide.get(), draws: mockWait.length }); }
}

beforeEach(() => {
  jest.useFakeTimers();
  mockStory.length = mockWait.length = seen.length = 0;
  offerSpot((done) => done({ x: 176, y: 345, k: 0.42 }));
  offerSheet((done) => done(310));
});
afterEach(async () => { await cleanup(); await later(20); jest.useRealTimers(); });

test("the first launch starts at its first moment", async () => {
  await open("hello", false, 100);
  expect(mockStory[0]).toBe(0);
  expect(mockStory.at(-1)).toBeGreaterThan(0.02);
  expect(mockWait.every((f) => f.u === 0)).toBe(true);    // the waiting HALO it takes over from hasn't moved
});

test("every other opening: he looks down, and while Today comes up he is not drawn again", async () => {
  await open("done", true, 1300);
  expect(Math.max(...mockWait.map((f) => f.u))).toBe(1);
  const up = seen.filter((f) => f.v > 0 && f.v < SLIDE);
  expect(up.length).toBeGreaterThan(5);
  expect(new Set(up.map((f) => f.draws)).size).toBe(1);
  expect(stage.drop.get()).toBe(494);                      // the page starts just below the screen
  expect(screen.root).toBeFalsy();
  expect(stage.cover.get()).toBe(0);
});

test("he doesn't move before the phone's own splash has gone from on top of him", async () => {
  expect((SplashScreen as unknown as { fade: { duration: number } }).fade.duration / 1000).toBeLessThan(HOLD);
  await open("done", true, 1300);
  expect(mockWait.filter((f) => f.u > 0).every((f) => f.t >= HOLD)).toBe(true);
});

test("with no page to come up he fades out where he is", async () => {
  await open("hello", true, 500);
  expect(mockStory).toEqual([]);
  expect(mockWait.every((f) => f.u === 0)).toBe(true);
  expect(screen.root).toBeFalsy();
  expect(stage.cover.get()).toBe(0);
});
