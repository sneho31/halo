import { monthGrid, monthOf, placeOf, pointed, xy } from "../face";

const size = 264;
/** The finger on the middle of a number points to that number, on every ring. */
test("every number on the clock is where the finger finds it", () => {
  for (let h = 0; h < 24; h++) {
    const a = placeOf("hour", h, false), p = xy(a.turn, a.out, size);
    expect([h, pointed("hour", p.x, p.y, size, { value: 0, h12: false })]).toEqual([h, h]);
    const b = placeOf("hour", h, true), q = xy(b.turn, b.out, size);
    expect([h, pointed("hour", q.x, q.y, size, { value: h * 60, h12: true })]).toEqual([h, h]);
  }
  for (let m = 0; m < 60; m++) { const a = placeOf("minute", m, true), p = xy(a.turn, a.out, size); expect([m, pointed("minute", p.x, p.y, size, { value: 0, h12: true })]).toEqual([m, m]); }
});

test("a tap near a printed minute takes that one", () => {
  const p = xy(6 * 14, 0.8, size);
  expect(pointed("minute", p.x, p.y, size, { value: 0, h12: true, tap: true })).toBe(15);
});

test("a month in whole weeks from Monday, also in February and over the new year", () => {
  const days = (at: number) => monthGrid(at).map((w) => w.map((d) => (d == null ? 0 : new Date(d).getDate())));
  expect(days(new Date(2027, 1, 10).getTime())).toEqual([[1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 13, 14], [15, 16, 17, 18, 19, 20, 21], [22, 23, 24, 25, 26, 27, 28]]);
  const jan = days(monthOf(new Date(2026, 11, 31).getTime(), 1));
  expect([jan[0], jan.flat().filter(Boolean).length]).toEqual([[0, 0, 0, 0, 1, 2, 3], 31]);
});
