/*
  Small pen marks that pop up beside HALO's head where he is too small to draw his own (the marks in art.ts need a big
  HALO): a "!", a scribble, sparks. While he is busy a new one comes every moment, in no fixed order; otherwise one mark
  goes with what he says. Each is drawn in a box of 120 units with its middle at 0,0; his head is to the lower right.
*/
import { apply, brush, clamp1, DROP, mv, oval, question, starOf, toPath, type Mood, type Shape } from "./art";

export type Doodle = "bang" | "bangs" | "huh" | "questions" | "burst" | "tangle" | "scratch" | "drops" | "steam" | "loops" | "swirl" | "sparks" | "bars";

/** the marks that suit each mood */
export const DOODLES: Record<Mood, Doodle[]> = {
  listening: ["bars", "burst", "bang", "bangs", "sparks", "swirl"],
  thinking: ["tangle", "huh", "questions", "scratch", "drops", "loops", "steam"],
  hello: ["burst"], explaining: ["bang", "burst"], happy: ["sparks", "burst", "swirl"], puzzled: ["questions", "huh"],
  worried: ["drops"], pause: ["steam"], quiet: [], focus: [],
};

/* longer lines, as points on the way: a messy ball of thread with its end hanging down, two loops running off, one loop */
const TANGLE: number[][] = (() => {
  const p: number[][] = [];
  for (let i = 0; i < 34; i++) { const a = i * 0.8 + 2.6, r = 0.66 + 0.34 * Math.sin(i * 0.47 + 1), turn = Math.sin(i * 0.31) * 0.6, x = Math.cos(a) * 40 * r, y = Math.sin(a) * 27 * r; p.push([x * Math.cos(turn) - y * Math.sin(turn), -15 + x * Math.sin(turn) + y * Math.cos(turn)]); }
  return [...p, [14, 16], [2, 24], [12, 34], [4, 44]];
})();
const LOOPS: number[][] = Array.from({ length: 27 }, (_, i) => { const a = -1.9 + i * 0.6; return [a * 5.4 - 28 - 17 * Math.sin(a), a * 3.3 - 20 + 17 * Math.cos(a)]; });
const SWIRL: number[][] = [[-48, 44], [-42, 22], [-28, 0], [-8, -14], ...Array.from({ length: 11 }, (_, i) => { const a = -1.75 + i * 0.6; return [17 + 18 * Math.cos(a), 0 + 18 * Math.sin(a)]; }), [18, -26], [32, -40], [48, -48]];

function stroke(out: Shape, pts: number[][], w: number, p: number, end = 0.55) { "worklet"; const b = brush(pts, w, p, end); if (b) out.push(b); }
/** how far the i-th of n strokes is: each starts a little before the last one is done */
function nth(p: number, i: number, n: number): number { "worklet"; return clamp1(p * (1 + (n - 1) * 0.6) - i * 0.6); }
function bang(p: number): Shape {
  "worklet";
  const out: Shape = [];
  stroke(out, [[2, -46], [0, 12]], 18, clamp1(p * 1.4), 0.5);
  if (p > 0.7) out.push(oval(-1, 36, 8.5, 8.5, 20));
  return out;
}

/** One mark: `p` is how much of it is drawn (0 to 1), `t` the seconds it has been there. */
export function doodle(kind: Doodle, p: number, t: number): Shape {
  "worklet";
  const out: Shape = [];
  switch (kind) {
    case "bang": return apply(bang(p), mv(0, 2, 6, 1.05));
    case "bangs": return [...apply(bang(nth(p, 0, 2)), mv(-19, 5, -12, 0.82)), ...apply(bang(nth(p, 1, 2)), mv(17, -2, 9, 1))];
    case "huh": return [...question(nth(p, 0, 2), mv(-19, 2, -10, 1.12)), ...apply(bang(nth(p, 1, 2)), mv(27, 0, 11, 0.86))];
    case "questions": return [...question(nth(p, 0, 2), mv(17, -4, 10, 1.15)), ...question(nth(p, 1, 2), mv(-26, 11, -16, 0.86))];
    case "burst":
      // three rays out from his head, each wide outside and thin towards him
      for (let i = 0; i < 3; i++) {
        const a = -2.356 + (i - 1) * 0.72, long = i === 1 ? 92 : 82, x = Math.cos(a), y = Math.sin(a);
        stroke(out, [[40 + x * long, 40 + y * long], [40 + x * (long + 42) * 0.5, 40 + y * (long + 42) * 0.5], [40 + x * 42, 40 + y * 42]], 19, nth(p, i, 3), 0.35);
      }
      return out;
    case "tangle":
      stroke(out, TANGLE, 6, p, 0.85);
      return out;
    case "scratch":
      stroke(out, [[-46, 36], [-16, -2], [44, -32]], 10, nth(p, 0, 4), 0.6);
      stroke(out, [[-34, -8], [-14, 30]], 9, nth(p, 1, 4), 0.6);
      stroke(out, [[-12, -30], [10, 14]], 9, nth(p, 2, 4), 0.6);
      stroke(out, [[14, -46], [32, -2]], 9, nth(p, 3, 4), 0.6);
      return out;
    case "drops":
      // three drops, one after the other, sliding a little as they go
      for (let i = 0; i < 3; i++) {
        const u = nth(p, i, 3), [x, y, s] = i === 0 ? [22, -26, 0.95] : i === 1 ? [-24, -8, 1.05] : [6, 24, 1.25];
        if (u > 0.05) out.push(apply([DROP], mv(x - t * 3, y + t * 5, 14, s * (0.5 + 0.5 * u)))[0]);
      }
      return out;
    case "steam":
      for (let i = 0; i < 3; i++) {
        const pts: number[][] = [], h = i === 1 ? 1 : 0.8;
        for (let j = 0; j < 11; j++) pts.push([(i - 1) * 30 + Math.sin(j * 0.74 + i * 0.9 + t * 3) * 8, 42 - j * 8.6 * h]);
        stroke(out, pts, 9.5, nth(p, i, 3), 0.5);
      }
      return out;
    case "loops":
      stroke(out, LOOPS, 8, p, 0.7);
      return out;
    case "swirl":
      stroke(out, SWIRL, 9, clamp1(p * 1.3), 0.7);
      stroke(out, [[-52, 8], [-42, -12]], 8, nth(p, 2, 3), 0.6);
      return out;
    case "sparks":
      starOf(-12, 10, 36, 7, 9.5, nth(p, 0, 2), 0.2, out);
      starOf(32, -32, 20, 6, 8, nth(p, 1, 2), 0.5, out);
      return out;
    default:
      // sound bars, moving like a voice
      for (let i = 0; i < 5; i++) {
        const h = [34, 68, 98, 62, 32][i] * p * (0.68 + 0.32 * Math.sin(t * 7.5 + i * 1.9) * Math.cos(t * 3.1 + i));
        stroke(out, [[(i - 2) * 21, -h / 2], [(i - 2) * 21 + 1, h / 2]], 11, h > 8 ? 1 : 0, 0.8);
      }
      return out;
  }
}

export interface Pick { kind: Doodle; tilt: number }
/** `n` marks for a mood in a random order: all of them come by before one returns, and never the same twice in a row */
export function picksFor(mood: Mood, n: number, random: () => number = Math.random): Pick[] {
  const out: Pick[] = [];
  let bag: Doodle[] = [];
  for (let i = 0; i < n && DOODLES[mood].length; i++) {
    if (!bag.length) bag = [...DOODLES[mood]];
    let k = Math.floor(random() * bag.length);
    if (bag[k] === out[i - 1]?.kind) k = (k + 1) % bag.length;
    out.push({ kind: bag.splice(k, 1)[0], tilt: Math.round(random() * 16 - 8) });
  }
  return out;
}

/** seconds one mark is there: drawn on, held, gone */
export const TURN = 1.5;
/** what shows `t` seconds in: the path and how solid it is. The order starts over when it is through */
export function doodleAt(picks: Pick[], t: number): { d: string; o: number } {
  "worklet";
  const n = Math.floor(t / TURN), u = t - n * TURN;
  if (!picks.length) return { d: "", o: 0 };
  const k = picks[n % picks.length], p = clamp1(u / 0.36), left = 1 - p;
  // it trembles like a drawing that is drawn again and again
  const shake = [0, 3, -2, 2][Math.floor(u * 7) % 4];
  const d = toPath(apply(doodle(k.kind, p, u), mv(0, 0, k.tilt + shake, 1 - 0.14 * left * left)));
  return { d, o: Math.round((1 - clamp1((u - 1.18) / 0.2)) * 100) / 100 };
}
