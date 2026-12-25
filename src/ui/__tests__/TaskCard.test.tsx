/* A task's card: its button finishes it, the rest of it opens the task. */
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

jest.mock("../../db/client", () => ({ getDb: () => null, initDb: async () => {} }));
jest.mock("../../state/notify", () => ({ setupNotifications: async () => {}, syncReminders: async () => {} }));

import { ThemeProvider } from "../ThemeProvider";
import { TaskCard } from "../TaskCard";
import { sampleDay } from "../today/testing/sample";

const input = sampleDay(new Date(2026, 10, 30, 10, 0).getTime());
const metrics = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const onPress = jest.fn(), onDone = jest.fn();
const show = (done?: boolean) => {
  const task = { ...input.tasks[0], title: "Call the bank", done };
  return render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><TaskCard task={task} sessions={[]} now={input.now} onPress={onPress} onDone={onDone} /></ThemeProvider></SafeAreaProvider>);
};
const finish = () => screen.getByRole("button", { name: "Mark done: Call the bank" });
const reopen = () => screen.getByRole("button", { name: "Done: Call the bank. Opens it again" });

beforeEach(() => { jest.useFakeTimers(); onPress.mockClear(); onDone.mockClear(); });
afterEach(() => { jest.useRealTimers(); });

test("Mark done finishes the task once, however fast it is tapped, and doesn't open it", async () => {
  await show();   // a task that was never finished has no `done`
  await fireEvent.press(finish());
  await fireEvent.press(reopen());   // it shows Done at once; still turning
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(onDone.mock.calls).toEqual([[true]]);
  expect(onPress).not.toHaveBeenCalled();
});

test("on a done task it opens the task again", async () => {
  await show(true);
  await fireEvent.press(reopen());
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(onDone.mock.calls).toEqual([[false]]);
});

test("the rest of the card opens the task's page", async () => {
  await show(false);
  await fireEvent.press(screen.getByText("Call the bank"));
  await fireEvent.press(screen.getByText(/^0 m of /));   // the progress too
  expect(onPress).toHaveBeenCalledTimes(2);
  expect(onDone).not.toHaveBeenCalled();
});
