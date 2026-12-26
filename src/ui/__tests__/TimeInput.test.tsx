/* A time typed by hand: when it counts, and what a button that saves does with a half-typed one. */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { setClock12 } from "../../engine/time";
import { ThemeProvider } from "../ThemeProvider";
import { TimeInput, useAfterTyping } from "../TimeInput";

const metrics = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const typed = jest.fn(), saved = jest.fn();

/** A page with one time and a button that saves it. Times before 9:00 aren't possible here. */
function Page({ first = 1080 }: { first?: number }) {
  const [at, setAt] = useState(first);
  const save = useAfterTyping(() => saved(at));
  return (
    <>
      <Text nativeID="from">From</Text>
      <TimeInput label="From" labelId="from" value={at} onTime={(m) => { typed(m); if (m < 540) return false; setAt(m); }} />
      <Pressable accessibilityRole="button" onPress={save}><Text>Save</Text></Pressable>
    </>
  );
}
const show = (first?: number) => render(<SafeAreaProvider initialMetrics={metrics}><ThemeProvider><Page first={first} /></ThemeProvider></SafeAreaProvider>);
const box = () => screen.getByDisplayValue(/.*/);
const value = () => box().props.value as string;
/** key by key, after what is there (the first key takes its place, as it is selected) */
const type = async (keys: string) => { for (const [i, k] of [...keys].entries()) await fireEvent.changeText(box(), i ? value() + k : k); };

beforeEach(() => { setClock12(false); typed.mockClear(); saved.mockClear(); });
afterAll(() => setClock12(false));

test("the label on screen names the box, and the time in it can be read", async () => {
  await show();
  expect(screen.getByLabelText("From").props.value).toBe("18:00");
});

test("a whole time counts at once, to the minute; the next digit starts a new one", async () => {
  await show();
  await type("194");
  expect(value()).toBe("19:4");
  expect(typed).not.toHaveBeenCalled();
  await fireEvent.changeText(box(), "19:41");
  expect(typed).toHaveBeenCalledWith(1181);
  expect(value()).toBe("19:41");
  await fireEvent.changeText(box(), "19:412");   // nothing was deleted first
  expect(value()).toBe("2");
});

test("a time that arrives at once, pasted or spoken, is taken as it is", async () => {
  await show(570);
  expect(value()).toBe("9:30");
  await fireEvent.changeText(box(), "12:00");
  expect(typed).toHaveBeenCalledWith(720);
  expect(value()).toBe("12:00");
});

test("a half-typed time counts when the box is left; nothing typed changes nothing", async () => {
  await show();
  await fireEvent(box(), "focus");
  await type("20");
  await fireEvent(box(), "blur");
  expect(typed).toHaveBeenCalledWith(1200);
  expect(value()).toBe("20:00");
  await fireEvent(box(), "focus");
  await fireEvent(box(), "blur");
  await fireEvent.changeText(box(), "");
  await fireEvent(box(), "blur");
  expect(typed).toHaveBeenCalledTimes(1);
  expect(value()).toBe("20:00");
});

test("a time that can't be is put back", async () => {
  await show();
  await type("830");
  expect(typed).toHaveBeenCalledWith(510);
  expect(value()).toBe("18:00");
});

test("a button that saves takes in what is still being typed, and saves nothing when that can't be", async () => {
  await show();
  const save = () => fireEvent.press(screen.getByRole("button", { name: "Save" }));
  await save();
  expect(saved).toHaveBeenLastCalledWith(1080);
  await type("21");
  await save();
  expect(saved).toHaveBeenLastCalledWith(1260);
  await type("7");
  await save();
  expect(saved).toHaveBeenCalledTimes(2);
  expect(value()).toBe("21:00");
});

test("what is half typed also counts when the box goes away", async () => {
  await show();
  await type("20");
  await screen.unmount();
  expect(typed).toHaveBeenCalledWith(1200);
});

test("on a 12-hour clock the half of the day is a button of its own", async () => {
  setClock12(true);
  await show();
  expect(value()).toBe("6:00");
  await type("915");
  expect(typed).toHaveBeenLastCalledWith(21 * 60 + 15);
  await fireEvent.press(screen.getByRole("button", { name: "From, PM" }));
  expect(typed).toHaveBeenLastCalledWith(9 * 60 + 15);
  expect(screen.getByRole("button", { name: "From, AM" })).toBeTruthy();
  await type("1830");   // 24-hour habits work too
  expect(typed).toHaveBeenLastCalledWith(18 * 60 + 30);
  expect(value()).toBe("6:30");
});
