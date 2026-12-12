import { fixSleep, fixWorkEnd, fixWorkStart, previousStep, startStep } from "../steps";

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

test("work times stay in range and at least an hour long", () => {
  expect(fixWorkStart(0, 1020)).toBe(300);
  expect(fixWorkStart(13 * 60, 12 * 60)).toBe(11 * 60);
  expect(fixWorkEnd(23 * 60, 540)).toBe(22 * 60);
  expect(fixWorkEnd(60, 13 * 60)).toBe(14 * 60);
});

test("the reminder question comes last, and back goes to the third question", () => {
  expect(previousStep("reminders", true)).toBe("q3");
  expect(startStep("reminders", true)).toBe("reminders");
});
