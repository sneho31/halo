import { act, render } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet, Text } from "react-native";

jest.mock("expo-router", () => ({ router: { back: () => {} } }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }) }));

import { barAndRing } from "../barSize";
import { Screen } from "../Screen";
import { TallPage } from "../TallPage";
import { ThemeProvider } from "../ThemeProvider";

const pages = {
  "Today and You": <Screen hero="you" header={<Text>You</Text>}><Text>Last row</Text></Screen>,
  "Week and Tasks": <TallPage tab title="Tasks"><Text>Last row</Text></TallPage>,
};

test.each(Object.entries(pages))("%s: the page ends above the bottom bar only while a screen reader is on", async (_name, page) => {
  let change: (on: boolean) => void = () => {};
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((_e: string, f: (on: boolean) => void) => { change = f; return { remove: () => {} }; }) as never);
  const r = await render(<ThemeProvider>{page}</ThemeProvider>);
  type Node = { props: { style?: object }; children: (Node | string)[] | null };
  const margins = (n: Node | string | null): number[] => (!n || typeof n === "string" ? [] : [(StyleSheet.flatten(n.props.style) as { marginBottom?: number } | undefined)?.marginBottom ?? 0, ...(n.children ?? []).flatMap(margins)]);
  const room = () => Math.max(...margins(r.toJSON() as Node | null));
  await act(async () => {});
  expect(room()).toBe(barAndRing(16));
  await act(async () => change(false));   // switched off while HALO is open
  expect(room()).toBe(0);
});

test("with a screen reader on, a page's name stays on top as its heading, and what is said under it is still there", async () => {
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
  const r = await render(<ThemeProvider><TallPage tab title="Tasks" sub="3 open"><Text>Last row</Text></TallPage></ThemeProvider>);
  await act(async () => {});
  expect(r.getByRole("header", { name: "Tasks" })).toBeTruthy();
  expect(r.getByText("3 open")).toBeTruthy();
  expect(r.getByText("Last row")).toBeTruthy();
});
