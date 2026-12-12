import { digitsOf, landing, nearestTurn, tickPath, wrapDay } from "../scrub";

test("a slow release settles on the nearest step; a throw carries on and still lands on a step", () => {
  expect(landing(571, 0, 15)).toBe(570);
  expect(landing(578, 0, 15)).toBe(585);
  const far = landing(570, 600, 15);
  expect(far).toBeGreaterThan(700);
  expect(far % 15).toBe(0);
  expect(landing(570, 1e9, 15) - 570).toBeLessThan(6 * 60);   // hours, never days
});

test("it loops: past midnight in both directions", () => {
  expect(wrapDay(1455)).toBe(15);
  expect(wrapDay(-30)).toBe(1410);
  expect(nearestTurn(1410, 30)).toBe(1470);    // 23:30 → 0:30 goes one hour forward
  expect(nearestTurn(30, 1410)).toBe(-30);     // and back
  expect(nearestTurn(2 * 1440 + 600, 615)).toBe(2 * 1440 + 615);
});

test("digits in both clock formats", () => {
  expect(digitsOf(570, true)).toEqual([0, 9, 3, 0, false]);
  expect(digitsOf(0, true)).toEqual([1, 2, 0, 0, false]);      // 12:00 AM
  expect(digitsOf(720, true)).toEqual([1, 2, 0, 0, true]);     // 12:00 PM
  expect(digitsOf(1439, false)).toEqual([2, 3, 5, 9, true]);
  expect(digitsOf(1440, false)).toEqual([0, 0, 0, 0, false]);
});

test("only the ticks in the window are drawn, and the centre ones are the tallest", () => {
  const d = tickPath(600, 264);
  const ticks = d.split("M").slice(1).map((t) => t.split(/ 9v/).map(Number));
  expect(ticks.length).toBeLessThan(40);
  const hours = ticks.filter(([, l]) => l > 20);
  expect(hours[0][0]).toBeCloseTo(132);
});
