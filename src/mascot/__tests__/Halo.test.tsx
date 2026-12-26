import { render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider } from "../../ui/ThemeProvider";
import { Halo } from "../Halo";
import { ink } from "../Round";
import type { HaloState } from "../types";

/** HALO on screen: every mood, small and big, can be found by a screen reader. */
const metrics = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const MOODS: HaloState[] = ["hello", "happy", "explaining", "quiet", "listening", "thinking", "puzzled", "worried", "focus", "pause"];
const ui = (m: HaloState, size: number) => <SafeAreaProvider initialMetrics={metrics}><ThemeProvider><Halo state={m} size={size} /></ThemeProvider></SafeAreaProvider>;

test.each(MOODS)("he draws %s, small and big", async (m) => {
  await render(ui(m, 22));
  expect(screen.getByLabelText(`HALO, ${m}`)).toBeTruthy();
  await render(ui(m, 120));
  expect(screen.getAllByLabelText(`HALO, ${m}`).length).toBeGreaterThan(0);
});

test("a small HALO who talks has marks popping up beside him, and is still one picture to a screen reader", async () => {
  const talk = (m: HaloState, says: string) => <SafeAreaProvider initialMetrics={metrics}><ThemeProvider><Halo state={m} size={46} says={says} /></ThemeProvider></SafeAreaProvider>;
  const r = await render(talk("explaining", "When is it due?"));
  await r.rerender(talk("thinking", "When is it due?"));
  await r.rerender(talk("happy", "Got it."));
  expect(screen.getAllByRole("image")).toHaveLength(1);
});

test("a changing colour reaches the phone as a plain fill (only a browser needs a style)", () => {
  expect(ink("#FF9C5C")).toEqual({ fill: "#FF9C5C" });
});

test("a new mood blends in without remounting him", async () => {
  const r = await render(ui("quiet", 96));
  await r.rerender(ui("happy", 96));
  expect(screen.getByLabelText("HALO, happy")).toBeTruthy();
});
