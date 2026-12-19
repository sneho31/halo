import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Badge } from "../Badge";
import { Stepper } from "../kit";
import { Segmented } from "../Segmented";
import { SystemError } from "../SystemError";
import { ThemeProvider } from "../ThemeProvider";

/** Component tests (task 1.12): what a person, or a screen reader, can find and do. */
const metrics = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const show = (ui: ReactElement) => render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider>{ui}</ThemeProvider></SafeAreaProvider>);

test("the error screen says what happened and its button works (no mascot, system voice)", async () => {
  const retry = jest.fn();
  await render(<SafeAreaProvider initialMetrics={metrics}><SystemError title="Something went wrong" body="Your tasks are saved." action="Try again" onAction={retry} /></SafeAreaProvider>);
  expect(screen.getByRole("header", { name: "Something went wrong" })).toBeTruthy();
  expect(screen.getByText("Your tasks are saved.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledTimes(1);
});

test("status badges use words, not only colour", async () => {
  await show(<Badge status="risk" />);
  expect(screen.getByText("At risk")).toBeTruthy();
});

test("a segmented choice is a set of radio buttons; choosing one reports it", async () => {
  const change = jest.fn();
  await show(<Segmented label="Mode" value="light" onChange={change} options={[{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} />);
  expect(screen.getByRole("radio", { name: "Light" }).props.accessibilityState).toMatchObject({ checked: true });
  await fireEvent.press(screen.getByRole("radio", { name: "Dark" }));
  // reported once the slide has landed, so slow work never stalls the motion
  await waitFor(() => expect(change).toHaveBeenCalledWith("dark"));
});

test("the stepper is one adjustable control for screen readers: swipe up adds, swipe down takes away", async () => {
  const plus = jest.fn(), minus = jest.fn();
  await show(<Stepper label="Number of sessions" value={3} onPlus={plus} onMinus={minus} />);
  const ctl = screen.getByRole("adjustable", { name: "Number of sessions" });
  expect(ctl.props.accessibilityValue).toMatchObject({ text: "3" });
  await fireEvent(ctl, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
  await fireEvent(ctl, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
  expect([plus.mock.calls.length, minus.mock.calls.length]).toEqual([1, 1]);
});
