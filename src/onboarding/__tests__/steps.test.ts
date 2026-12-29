import { fixSleep, previousStep, startStep } from "../steps";

test("a new user starts at hello; someone with tasks skips the first run", () => {
  expect(startStep(undefined, false)).toBe("hello");
  expect(startStep(undefined, true)).toBe("done");
});

test("closing the app half-way continues at the same step", () => {
  expect(startStep("q2", true)).toBe("q2");
  expect(startStep("done", false)).toBe("done");
});

test("a saved step that makes no sense is repaired", () => {
  expect(startStep("banana", false)).toBe("hello");
  expect(startStep("preview", false)).toBe("task");
});

test("back goes one step back, and never asks for a planned task again", () => {
  expect(previousStep("q3", true)).toBe("q2");
  expect(previousStep("q1", true)).toBe("preview");
  expect(previousStep("q1", false)).toBe("task");
  expect(previousStep("preview", true)).toBeNull();
  expect(previousStep("hello", false)).toBeNull();
});

test("bedtime goes past midnight; a night that is too short or too long is corrected to the nearest allowed time", () => {
  const p = { sleep: 23 * 60, wake: 420 };
  expect(fixSleep(p, "sleep", 60)).toBe(60);
  expect(fixSleep(p, "sleep", 0)).toBe(0);
  expect(fixSleep(p, "sleep", 6 * 60)).toBe(4 * 60);      // 1 h of sleep → 3 h
  expect(fixSleep(p, "sleep", 16 * 60)).toBe(17 * 60);    // 15 h of sleep → 14 h
  expect(fixSleep(p, "wake", 14 * 60)).toBe(13 * 60);
  for (let v = 0; v < 1440; v += 15) for (const which of ["sleep", "wake"] as const) {
    const t = { ...p, [which]: fixSleep(p, which, v) };
    const len = (t.wake - t.sleep + 1440) % 1440;
    expect(len).toBeGreaterThanOrEqual(180);
    expect(len).toBeLessThanOrEqual(840);
  }
});

test("after the questions come reminders, then backup, and back goes the same way", () => {
  expect(previousStep("reminders", true)).toBe("q3");
  expect(previousStep("backup", true)).toBe("reminders");
  expect(startStep("reminders", true)).toBe("reminders");
});

test("bringing a backup back: from hello, or from the backup question; afterwards there is nothing to go back to", () => {
  expect(previousStep("restore", false)).toBe("hello");
  expect(previousStep("restore", true)).toBe("backup");
  expect(previousStep("reminders", true, true)).toBeNull();
});
