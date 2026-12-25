/*
  HALO's two openings, as functions of time in seconds, ported from the approved design (the openings page).
  Each says where everything is; Launch.tsx only draws it. Points are on the screen, in dp. HALO's own drawing
  (src/mascot/art.ts, 500 units) is put on the screen by his ground point (250, 430) and a scale k (dp per unit).
  The design was laid out on a 360 x 780 phone with HALO at k 0.42; distances in dp grow with k (q = k / 0.42).
  Everything here can run on the UI thread.
*/
import { apply, AT, between, BR, BX, BY, clamp1, clip, figure, lerp, LIFT, marks, move, mul, oval, poseAt, size, smooth, toPath, turnBy, type Mat, type Pal, type Pose, type Poly, type Shape } from "../mascot/art";

/** Today coming up on every opening, HALO's look down just before it, and the first launch, in seconds */
export const SLIDE = 0.56;
export const LOOK = 0.14;
export const FIRST = 3.9;

export interface Spot { x: number; y: number; k: number }

const PI = Math.PI;
export function ramp(t: number, a: number, b: number): number { "worklet"; return smooth((t - a) / (b - a)); }
export function out(t: number, a: number, b: number, p = 3): number { "worklet"; return 1 - Math.pow(1 - clamp1((t - a) / (b - a)), p); }
/** a swing that dies away, starting at `a` */
function swing(t: number, a: number, rate: number, fall: number): number { "worklet"; const x = Math.max(0, t - a); return Math.sin(rate * x) * Math.exp(-fall * x); }
/** HALO's drawing put on the screen: his ground point on (x, y), k dp per unit */
export function place(x: number, y: number, k: number): Mat { "worklet"; return mul(mul(move(x, y), size(k)), move(-BX, -BY - BR)); }
/** two colours mixed (t = 0: a, t = 1: b) */
export function mixHex(a: string, b: string, t: number): string {
  "worklet";
  if (t <= 0) return a;
  if (t >= 1) return b;
  let s = "#";
  for (let i = 1; i < 7; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16), v = Math.round(x + (y - x) * t);
    s += (v < 16 ? "0" : "") + v.toString(16);
  }
  return s;
}

/* ---- every opening: he waits, sees Today coming and ducks behind it ---- */
/** he stands still at first: the phone's own splash is fading out on top of him, and building the screens would make a glance stutter */
export const HOLD = 0.3;
/** what he does while the app gets ready. It repeats for as long as it takes, and can stop at any moment */
const WAIT: [number, Pose][] = [
  [0, {}], [0.22, { ex: -28, tilt: -3, tip: -2 }], [0.58, { ex: 26, tilt: 3, tip: 3 }], [0.98, {}],
  [1.2, { ex: -24, ey: -20, h: 0.88, tilt: -4, tip: 5 }], [2.75, {}], [3.05, { h: 0.55, ey: 9, sq: 0.965, lift: -5, tip: 4 }], [3.6, {}],
];
export const WAIT_LOOP = 3.8;
export function waiting(t0: number): { s: Pose; scribble: number } {
  "worklet";
  const t = Math.max(0, t0 - HOLD) % WAIT_LOOP;
  let i = 0;
  while (i < WAIT.length - 1 && WAIT[i + 1][0] <= t) i++;
  const s = between(i ? WAIT[i - 1][1] : {}, WAIT[i][1], ramp(t, WAIT[i][0], WAIT[i][0] + (i === 6 ? 0.28 : 0.11)));
  // the eyes shut for an instant between looks
  const shut = Math.max(ramp(t, 1, 1.05) * (1 - ramp(t, 1.07, 1.15)), ramp(t, 2.75, 2.8) * (1 - ramp(t, 2.82, 2.9)));
  s.h = (s.h ?? 1) * (1 - 0.92 * shut);
  s.sq = (s.sq ?? 1) * (1 + 0.006 * Math.sin((t * 6.28) / 1.9));
  return { s, scribble: t < 2.55 ? clamp1((t - 1.32) / 0.95) : 1 - clamp1((t - 2.55) / 0.2) };
}

/** Today's sheet: how much of its drop is left (it starts just below the screen) */
export function sheetLeft(v: number): number { "worklet"; return 1 - out(v, 0, 0.52, 3.2); }
/** Today's header: how far it has faded in, and how far it still sits below its place */
export function headIn(v: number): number { "worklet"; return ramp(v, 0.24, 0.48); }
export function headDrop(v: number): number { "worklet"; return 10 * (1 - out(v, 0.24, SLIDE)); }

/** he looks down at the page that is about to come up */
const DOWN: Pose = { ey: 20, h: 0.84, sq: 0.98, tip: 3 };
/**
 * Him on the splash after t seconds of waiting. u: how far he has got with his look down, from wherever the waiting
 * was. At 1 he holds that pose whatever t does, so from then on he is one picture and only has to be moved.
 */
export function waitScene(t: number, u: number): { s: Pose; scribble: number; markO: number } {
  "worklet";
  const w = waiting(t);
  return { s: u > 0 ? between(w.s, DOWN, smooth(u)) : w.s, scribble: w.scribble, markO: w.scribble > 0.02 ? 1 - clamp1(u * 2) : 0 };
}
/** his height with the halo on, from his feet up (units) */
const TALLEST = 360;
/** how far down behind the page he goes: enough for it to hide him, halo and all, however high it stops */
export function duckBy(from: Spot, sheetTop: number): number { "worklet"; return Math.max(110 * from.k, sheetTop + 40 * from.k - (from.y - TALLEST * from.k)); }
/** and how much of that he has gone at v seconds: he is out of sight before his small face in the header shows */
export function ducked(v: number): number { "worklet"; return ramp(v, 0.04, 0.34); }
/** Today's sheet starts this far below the screen (dp) */
export const BELOW = 24;
/** how much of the screen's bottom the page has covered (dp): he is seen only above that */
export function covered(v: number, drop: number): number { "worklet"; return Math.max(0, drop * (1 - sheetLeft(v)) - BELOW); }

/* ---- first launch: who's in the ring? ----
   One idea, told with the eyes first, the body after them and the halo last. He ducks away and his halo stays behind;
   it tumbles and lands flat; quiet; it twitches; he pushes up through it, so it stretches around him; he looks left,
   looks right and finds you; he hops, the halo squeezes off the top of his head, and comes down crooked. */
export const T = { duck: 0.34, down: 0.94, twitch: 1.22, peek: 1.44, left: 1.68, right: 2.02, you: 2.38, gather: 2.6, jump: 2.74, land: 3.06, on: 3.22, smile: 3.3 };
/** how much of a circle the halo shows: worn (as drawn on him) and lying on the ground */
const WORN = 36 / 82, LYING = 0.33;

/** a value over time: [time, value] pairs, eased between them; repeat a value to hold it */
function track(t: number, keys: number[][]): number {
  "worklet";
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1][0] <= t) i++;
  const a = keys[i], b = keys[i + 1];
  return !b || t <= a[0] ? a[1] : lerp(a[1], b[1], ramp(t, a[0], b[0]));
}
function shutAt(t: number, times: number[]): number {
  "worklet";
  let m = 0;
  for (let i = 0; i < times.length; i++) { const v = times[i]; m = Math.max(m, ramp(t, v, v + 0.05) * (1 - ramp(t, v + 0.07, v + 0.14))); }
  return 1 - 0.92 * m;
}
/** half an ellipse from (-p, d) to (p, d), over the top (up) or under the bottom */
function halfE(p: number, q: number, up: boolean, d: number, n = 24): Poly {
  "worklet";
  const o: Poly = [];
  for (let i = 0; i <= n; i++) { const a = up ? PI + (i / n) * PI : PI - (i / n) * PI; o.push(p * Math.cos(a), d + q * Math.sin(a)); }
  return o;
}
function rev(p: Poly): Poly { "worklet"; const o: Poly = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; }

/** a cut that keeps everything above y, plus the lower half of an ellipse below it (the inside of a ring seen from above) */
export interface Lip { x: number; y: number; rx: number; ry: number }
function cut(sh: Shape, lip: Lip): Shape {
  "worklet";
  // two convex pieces; they overlap by half a dp, so no seam shows where they meet
  const top: Poly = [lip.x - 3000, lip.y - 4000, lip.x + 3000, lip.y - 4000, lip.x + 3000, lip.y + 0.5, lip.x - 3000, lip.y + 0.5];
  const bowl: Poly = [];
  for (let i = 0; i <= 24; i++) { const a = (i / 24) * PI; bowl.push(lip.x + lip.rx * Math.cos(a), lip.y + lip.ry * Math.sin(a)); }
  const o: Shape = [];
  for (let i = 0; i < sh.length; i++) {
    const a = clip(sh[i], top), b = clip(sh[i], bowl);
    if (a.length >= 6) o.push(a);
    if (b.length >= 6) o.push(b);
  }
  return o;
}

/** the halo as a loose ring: the half behind him, the half in front of him, the opening. rx = half its width; it thins as it stretches */
function hoop(x: number, y: number, rx: number, flat: number, rot: number, K: number) {
  "worklet";
  const BAND = 24 * K, REST_RX = 82 * K, THICK = 11 * K;
  const w = BAND * Math.sqrt(REST_RX / rx), ry = rx * flat, a = rx - w, b = Math.max(0.5, ry - w * (0.25 + 0.95 * flat)), th = THICK * Math.min(1, 1.3 - flat);
  const m = mul(move(x, y), turnBy(rot));
  const face = (up: boolean): Poly => [...halfE(rx, ry, up, 0), ...rev(halfE(a, b, up, 0))];
  return {
    backWall: apply([[...halfE(a, b, true, 0), ...rev(halfE(a, b, true, th))]], m),
    backFace: apply([face(true)], m),
    bridges: apply([[-rx, -0.7, -a, -0.7, -a, 0.7, -rx, 0.7], [a, -0.7, rx, -0.7, rx, 0.7, a, 0.7]], m),
    frontWall: apply([[...halfE(rx, ry, false, 0), ...rev(halfE(rx, ry, false, th))]], m),
    frontFace: apply([face(false)], m),
    hole: apply([oval(0, 0, a + 1, b + 1, 48)], m),
    shade: apply([[...halfE(rx, ry, false, th), ...rev(halfE(rx, ry, false, th + 4))]], m),
    /** everything of him that is above the middle of the front band (not turned with the ring, as in the design) */
    lip: { x, y, rx: rx - w / 2, ry: (ry + b) / 2 } as Lip,
  };
}

/** the colours of the first launch */
export interface FirstCols {
  /** HALO on the splash, and HALO on the page */
  hero: Pal; on: Pal;
  /** the page, the opening in the ground (the splash colour, a little lighter in the dark modes), his shadow on the page */
  page: string; hole: string; shadow: string;
}

/** the layers of the ring stage, bottom to top */
export const STAGE = [
  "ringShade", "hole", "opening", "stars", "backWall", "backFace", "body", "shade", "shadow", "eyes", "ringLow", "ringTop", "backWall2", "backFace2", "bridges", "frontWall", "frontFace",
] as const;
export type StageLayer = (typeof STAGE)[number];
export interface FirstFrame {
  /** him on the splash until he drops away: his pose, and how far he has fallen (dp) */
  fall: { on: boolean; s: Pose; y: number };
  /** the top of the page as it comes up (dp from the top of the screen); 1 once it covers the screen */
  pageTop: number; page: number;
  /** the ring stage, in screen dp: path, colour and opacity of each layer */
  d: Record<StageLayer, string>; fill: Record<StageLayer, string>; o: Record<StageLayer, number>;
}

/** where the halo sits when he wears it, on the screen */
function wornAt(x: number, y: number, sq: number, K: number): [number, number] {
  "worklet";
  const a = (AT * PI) / 180, d = BR - 9 + LIFT;
  return [x + (Math.sin(a) * d * K) / Math.sqrt(sq), y - (BR + Math.cos(a) * d) * K * sq];
}

/**
 * The first launch at t seconds. from: his place on the splash; home: his place on the welcome screen; H: the screen's height.
 */
export function firstScene(t: number, from: Spot, home: Spot, H: number, col: FirstCols): FirstFrame {
  "worklet";
  const K = home.k, q = K / 0.42, x = home.x, GROUND = home.y, R = BR * K, TALL = 2 * R, REST_RX = 82 * K, BAND = 24 * K;
  const chord = (h: number) => Math.sqrt(Math.max(0, R * R - h * h));
  // how far his feet are below the ground: hidden, peeking, then up and out
  const depth = (tt: number) => {
    if (tt < T.jump) return track(tt, [[T.peek, TALL + 14 * q], [T.peek + 0.22, 66 * q], [T.peek + 0.32, 71 * q], [T.you + 0.04, 71 * q], [T.you + 0.18, 64 * q], [T.gather, 64 * q], [T.jump, 88 * q]]);
    const u = clamp1((tt - T.jump) / (T.land - T.jump));
    return lerp(88 * q, 0, u) - 158 * q * u * (1 - u); // thrown up, falls back to the ground
  };
  const D = depth(t), rise = ramp(t, 0.36, 0.76), light = ramp(t, 0.45, 0.7);
  const ring = { now: mixHex(col.hero.now, col.on.now, light), nowLow: mixHex(col.hero.nowLow, col.on.nowLow, light) };
  const f: FirstFrame = { fall: { on: false, s: {}, y: 0 }, pageTop: H, page: rise >= 1 ? 1 : 0, d: {} as Record<StageLayer, string>, fill: {} as Record<StageLayer, string>, o: {} as Record<StageLayer, number> };
  for (let i = 0; i < STAGE.length; i++) { f.d[STAGE[i]] = ""; f.o[STAGE[i]] = 1; f.fill[STAGE[i]] = "#000000"; }
  const put = (layer: StageLayer, sh: Shape, fill: string, o = 1) => { f.d[layer] = toPath(sh); f.fill[layer] = fill; f.o[layer] = o; };
  const him = (fig: ReturnType<typeof figure>, lip: Lip | null) => {
    const c = (sh: Shape) => (lip ? cut(sh, lip) : sh);
    put("body", c(fig.body), col.on.body); put("shade", c(fig.shade), col.on.low); put("shadow", c(fig.shadow), col.on.low);
    put("eyes", c(fig.eyes), col.on.eye); put("ringLow", c(fig.ringLow), col.on.nowLow); put("ringTop", c(fig.ringTop), col.on.now);
  };

  // he looks down, then drops away as the page comes up (until it has covered him); his halo doesn't follow
  if (rise < 1) {
    const fall = Math.max(0, t - T.duck), down = ramp(t, 0.22, 0.29), dip = ramp(t, 0.22, T.duck);
    f.fall = { on: true, y: 1900 * q * fall * fall, s: { hat: t < T.duck, h: shutAt(t, [0.06]) * lerp(1, 0.8, down), ey: 15 * down, sq: 1 - 0.07 * dip + 0.16 * ramp(fall, 0, 0.12) } };
    f.pageTop = H * (1 - rise);
  }
  // eyes first; the body follows them a moment later, and the ring after that
  const look = track(t, [[T.left, 0], [T.left + 0.07, -31], [T.right, -31], [T.right + 0.08, 31], [T.you, 31], [T.you + 0.07, 0]]);
  const turn = track(t, [[T.left + 0.06, 0], [T.left + 0.22, -5], [T.right + 0.07, -5], [T.right + 0.25, 5], [T.you + 0.06, 5], [T.you + 0.2, 0]]);
  const drag = track(t, [[T.left + 0.12, 0], [T.left + 0.32, -2.6], [T.right + 0.14, -2.6], [T.right + 0.36, 2.6], [T.you + 0.12, 2.6], [T.you + 0.3, 0]]);
  const u = clamp1((t - T.jump) / (T.land - T.jump)), p = clamp1((t - T.jump) / (T.on - T.jump));

  if (t >= T.duck && t < T.jump) { // the ring by itself, then with him in it
    const v = clamp1((t - T.duck) / (T.down - T.duck)), [x0, y0] = wornAt(from.x, from.y, 0.93, from.k), rock = swing(t, T.down, 30, 8.5);
    const tw = t > T.twitch && t < T.peek ? Math.sin(clamp1((t - T.twitch) / 0.2) * PI * 2) * (1 - clamp1((t - T.twitch) / 0.24)) : 0;
    const inIt = t > T.peek ? chord(D - R) : 0, rx = Math.max(REST_RX, inIt + 3 * q + BAND * 0.75) + (t > T.peek ? 2.2 * q * swing(t, T.peek + 0.16, 30, 12) : 0);
    const flat = v < 1 ? lerp(WORN, LYING, ramp(v, 0.5, 1)) + 0.5 * Math.sin(PI * Math.pow(v, 0.8)) * (1 - v * 0.35) : LYING;
    const rot = AT * (1 - ramp(v, 0, 0.62)) - 15 * Math.sin(PI * clamp1((v - 0.3) / 0.7)) + 8 * rock + 7 * tw + drag;
    const h = hoop(lerp(x0, x, ramp(v, 0, 0.9)), lerp(y0, GROUND, v * v) - 66 * q * 4 * v * (1 - v) * (1 - 0.3 * v) - Math.abs(rock) * 6 * q - 5 * q * Math.abs(tw), rx, flat, rot, K);
    const open = ramp(t, T.twitch + 0.02, T.peek - 0.02);
    if (v > 0.82) put("ringShade", h.shade, col.shadow, ramp(v, 0.82, 1));
    if (open > 0) put("hole", h.hole, mixHex(col.page, col.hole, open));
    put("backWall", h.backWall, ring.nowLow); put("backFace", h.backFace, ring.now);
    if (t >= T.peek) {
      const eyes = {
        ex: look, ey: track(t, [[T.you, -20], [T.you + 0.1, -26], [T.gather, -26], [T.jump, -8]]),
        h: track(t, [[T.peek + 0.1, 0.1], [T.peek + 0.22, 0.8], [T.you, 0.8], [T.you + 0.12, 0.98], [T.gather, 0.98], [T.jump, 0.6]]) * shutAt(t, [T.right - 0.01, T.you + 0.16]),
      };
      him(figure({ ...eyes, hat: false, tilt: turn, sq: track(t, [[T.gather, 1], [T.jump, 0.94]]) }, place(x, GROUND + D, K)), h.lip);
    }
    put("bridges", h.bridges, ring.now); put("frontWall", h.frontWall, ring.nowLow); put("frontFace", h.frontFace, ring.now);
  }
  if (t >= T.jump) {
    const give = swing(t, T.land, 17, 8.5), nod = swing(t, T.on, 20, 10), on = t >= T.on, smile = t >= T.smile, w = t - T.smile, calm = ramp(t, T.smile, T.smile + 0.5);
    const live = poseAt("happy", 0.15 + Math.max(0, w)), y = GROUND + D;
    const s: Pose = {
      eyes: smile ? "smile" : "pill", k: live.k, h: track(t, [[T.jump, 0.6], [T.jump + 0.08, 1.05], [T.land, 1]]),
      ey: smile ? live.ey : track(t, [[T.jump, -8], [T.jump + 0.12, -22], [T.land, -14], [T.on, -14], [T.smile, 0]]), ex: 0,
      hat: on, tip: 8 * nod + (live.tip ?? 0) * calm, lift: -9 * Math.max(0, nod) + (smile ? live.lift ?? 0 : 0),
      tilt: -4 * Math.sin(PI * u) + 2.5 * nod + (live.tilt ?? 0) * calm,
      sq: lerp(0.94, 1, ramp(t, T.jump, T.jump + 0.06)) + 0.11 * Math.sin(PI * clamp1(u * 1.5)) * (u < 0.67 ? 1 : 0) - 0.15 * give - 0.05 * nod + (smile ? (live.sq ?? 1) - 1 : 0),
    };
    // the opening closes under his feet and turns into his shadow
    const gone = ramp(t, T.jump + 0.06, T.jump + 0.2), wide = D > 0 ? Math.max(8 * q, chord(D - R)) + 4 * q : 0;
    const rx = Math.max(wide, 54 * q * ramp(t, T.jump + 0.12, T.land)), ry = lerp(rx * 0.315, 3.4 * q, gone);
    put("opening", [oval(x, GROUND, rx, ry, 64)], mixHex(col.hole, col.shadow, gone));
    // the ring rides up with him, squeezes off the top of his head, turns over in the air and drops back on
    if (!on) {
      const sq = s.sq ?? 1;
      const high = p < 0.5 ? track(p, [[0, (88 * q) / 0.94 - R], [0.14, 35 * q], [0.5, 128 * q]]) : 128 * q - (128 * q - 66 * q) * Math.pow((p - 0.5) / 0.5, 2);
      const a = (AT * ramp(p, 0.3, 1) * PI) / 180, around = high < R;
      const h = hoop(x + Math.sin(a) * high, y - R * sq - Math.cos(a) * high * sq, Math.max(REST_RX, (around ? chord(high) : 0) + 3 * q + BAND * 0.75),
        lerp(LYING, WORN, p) + 0.42 * Math.sin(PI * ramp(p, 0.16, 1)), AT * ramp(p, 0.62, 1) - 24 * Math.sin(PI * clamp1((p - 0.12) / 0.8)), K);
      if (around) { put("backWall", h.backWall, ring.nowLow); put("backFace", h.backFace, ring.now); }
      else { put("backWall2", h.backWall, ring.nowLow); put("backFace2", h.backFace, ring.now); }
      put("bridges", h.bridges, ring.now); put("frontWall", h.frontWall, ring.nowLow); put("frontFace", h.frontFace, ring.now);
    }
    const stars = smile ? live.p ?? 0 : 0;
    if (stars > 0.01) { const ms = marks("happy", stars, 0); put("stars", apply(ms[0].shape, place(x, GROUND, K)), col.on.now); }
    him(figure(s, place(x, y, K)), D > 1 ? { x, y: GROUND, rx, ry } : null);
  }
  return f;
}

/** the welcome text coming in at the end of the first launch: d = how much later this piece starts */
export function textIn(t: number, d: number): { opacity: number; transform: { translateY: number }[] } {
  "worklet";
  const o = out(t, T.land + 0.04 + d, T.land + 0.42 + d, 3);
  return { opacity: o, transform: [{ translateY: 14 * (1 - o) }] };
}
