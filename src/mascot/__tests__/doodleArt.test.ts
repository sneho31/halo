import { MOODS, toPath } from "../art";
import { doodle, doodleAt, DOODLES, picksFor, TURN, type Doodle } from "../doodleArt";

/** The pen marks beside HALO's head: clean at every moment, inside their box, and in a really mixed order. */
const KINDS = [...new Set(MOODS.flatMap((m) => DOODLES[m]))] as Doodle[];

test("every mark is drawn cleanly from the first bit to the last, and stays inside its box", () => {
  for (const kind of KINDS) {
    for (let u = 0; u <= TURN; u += 0.07) {
      const shape = doodle(kind, Math.min(1, u / 0.36), u);
      expect(toPath(shape)).not.toMatch(/NaN|Infinity/);
      for (const p of shape) for (const v of p) expect(Math.abs(v)).toBeLessThanOrEqual(60);
    }
    expect(toPath(doodle(kind, 1, 0.5))).toMatch(/^M/);
  }
});

test("while he is busy the marks come in a random order: all of them, never the same twice in a row", () => {
  for (const mood of ["listening", "thinking"] as const) {
    for (let run = 0; run < 40; run++) {
      const kinds = picksFor(mood, 21).map((x) => x.kind), pool = DOODLES[mood];
      expect(new Set(kinds.slice(0, pool.length)).size).toBe(pool.length);
      kinds.forEach((k, i) => { if (i) expect(k).not.toBe(kinds[i - 1]); });
    }
    const orders = new Set(Array.from({ length: 20 }, () => picksFor(mood, 6).map((x) => x.kind).join()));
    expect(orders.size).toBeGreaterThan(5);
  }
});

test("a mark is drawn on, held, and gone before the next one", () => {
  const picks = [{ kind: "bang" as const, tilt: 0 }, { kind: "drops" as const, tilt: 4 }];
  expect(doodleAt(picks, 0.6).o).toBe(1);
  expect(doodleAt(picks, TURN - 0.05).o).toBe(0);
  expect(doodleAt(picks, 0.6).d).not.toBe(doodleAt(picks, TURN + 0.6).d);
  expect(doodleAt(picks, 2 * TURN + 0.6)).toEqual(doodleAt(picks, 0.6));   // the order starts over
  expect(doodleAt([], 0.6)).toEqual({ d: "", o: 0 });
  expect(picksFor("quiet", 1)).toEqual([]);
});
