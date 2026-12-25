/*
  HALO, drawn with numbers: one round body, two eyes, a halo worn crooked, and a few marks drawn with the same pen.
  Ported from the approved design (the moods page). Everything is a pure function of time in a 500-unit space (the body
  is a circle of 150 at 250,280, feet on y = 430). Every function can run on the UI thread ('worklet'), so HALO moves
  without React.

  Shapes are polygons (flat lists of x, y), so a turn, a squash or a clip is exact; `toPath` writes them as SVG path data.
  A shape is a list of polygons filled with the nonzero rule: a hole runs the other way round.
*/

export type Mood = "hello" | "happy" | "explaining" | "quiet" | "listening" | "thinking" | "puzzled" | "worried" | "focus" | "pause";
export const MOODS: Mood[] = ["hello", "happy", "explaining", "quiet", "listening", "thinking", "puzzled", "worried", "focus", "pause"];
export type Eyes = "pill" | "shut" | "smile";

/** A moment of HALO: which eyes and their height, where he looks, how he leans and squashes, and the halo's tip and lift. */
export interface Pose {
  eyes?: Eyes; h?: number; h2?: number; wide?: number; lid?: number; k?: number;
  /** smile eyes only: their height while they are still open (a pill that is turning into the smile) */
  hs?: number;
  ex?: number; ey?: number; tilt?: number; tip?: number; lift?: number; sq?: number; hop?: number;
  /** how far the mood's marks are drawn, 0 to 1 */
  p?: number;
  /** false leaves the halo off, "shadow" keeps only its shadow on him */
  hat?: boolean | "shadow";
}

export type Poly = number[];
export type Shape = Poly[];
/** an affine transform, as SVG writes it: x' = a x + c y + e, y' = b x + d y + f */
export type Mat = [number, number, number, number, number, number];

export interface Pal { body: string; low: string; eye: string; now: string; nowLow: string; mark: string; cool: string }
/** light: on light surfaces; dark: on the dark header and in both dark modes */
export const BP: Record<"light" | "dark", Pal> = {
  light: { body: "#0B3536", low: "#062A30", eye: "#FFFFFF", now: "#FF9C5C", nowLow: "#E27A48", mark: "#0B3536", cool: "#3FA39C" },
  dark: { body: "#BFEAE1", low: "#8FD3CA", eye: "#0B2C2F", now: "#FFB088", nowLow: "#E98855", mark: "#BFEAE1", cool: "#6CC5BC" },
};
/** HALO as he is on the app icon: cream. The splash picture and the openings that start from it use the same colours */
export const ICON: Pal = { body: "#F7F4EC", low: "#D9D3C4", eye: "#0B3033", now: "#FFA26E", nowLow: "#DC7844", mark: "#F7F4EC", cool: "#6CC5BC" };

export const BX = 250, BY = 280, BR = 150;
const PI = Math.PI;

/* ---- numbers ---- */
export function clamp1(v: number): number { "worklet"; return Math.max(0, Math.min(1, v)); }
export function smooth(u: number): number { "worklet"; const v = clamp1(u); return v * v * (3 - 2 * v); }
export function lerp(a: number, b: number, t: number): number { "worklet"; return a + (b - a) * t; }
const pop = (u: number): number => { "worklet"; const v = clamp1(u) - 1; return 1 + 2.7 * v * v * v + 1.7 * v * v; };
const wob = (t: number, r: number, a: number): number => { "worklet"; return a * Math.sin(t * r); };
/** shut for a moment every few seconds */
export function blink(t: number, every = 3.6, at = 2.2): number { "worklet"; const u = Math.abs((t % every) - at); return u < 0.09 ? Math.max(0.08, u / 0.09) : 1; }
/** a mark that draws itself, stays, then clears */
const come = (t: number, loop: number, inn = 0.45, stay = 0.72): number => { "worklet"; const u = t % loop; return u < loop * stay ? clamp1(u / inn) : 1 - clamp1((u - loop * stay) / 0.25); };

/* ---- transforms ---- */
export const ID: Mat = [1, 0, 0, 1, 0, 0];
export function mul(a: Mat, b: Mat): Mat {
  "worklet";
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}
export function move(x: number, y: number): Mat { "worklet"; return [1, 0, 0, 1, x, y]; }
export function turnBy(deg: number): Mat { "worklet"; const r = (deg * PI) / 180, c = Math.cos(r), s = Math.sin(r); return [c, s, -s, c, 0, 0]; }
export function size(x: number, y = x): Mat { "worklet"; return [x, 0, 0, y, 0, 0]; }
/** translate, turn, scale: SVG's mv(x, y, r, s) */
export function mv(x: number, y: number, r: number, s: number): Mat { "worklet"; return mul(mul(move(x, y), turnBy(r)), size(s)); }
export function apply(sh: Shape, m: Mat): Shape {
  "worklet";
  const out: Shape = [];
  for (let k = 0; k < sh.length; k++) {
    const p = sh[k], o: Poly = new Array(p.length);
    for (let i = 0; i < p.length; i += 2) { const x = p[i], y = p[i + 1]; o[i] = m[0] * x + m[2] * y + m[4]; o[i + 1] = m[1] * x + m[3] * y + m[5]; }
    out.push(o);
  }
  return out;
}

/** SVG path data; `f` = 10 keeps one decimal */
export function toPath(sh: Shape, f = 10): string {
  "worklet";
  let s = "";
  for (let k = 0; k < sh.length; k++) {
    const p = sh[k];
    if (p.length < 6) continue;
    s += "M" + Math.round(p[0] * f) / f + " " + Math.round(p[1] * f) / f;
    for (let i = 2; i < p.length; i += 2) s += "L" + Math.round(p[i] * f) / f + " " + Math.round(p[i + 1] * f) / f;
    s += "Z";
  }
  return s;
}

/* ---- shapes ---- */
/** an ellipse as a polygon; `back` runs the other way round (a hole) */
export function oval(cx: number, cy: number, rx: number, ry: number, n = 48, back = false): Poly {
  "worklet";
  const p: Poly = new Array(2 * n);
  for (let i = 0; i < n; i++) { const a = ((back ? -i : i) / n) * 2 * PI; p[2 * i] = cx + rx * Math.cos(a); p[2 * i + 1] = cy + ry * Math.sin(a); }
  return p;
}
/** a rectangle with round corners of radius r */
export function roundRect(x0: number, y0: number, w: number, h: number, r: number): Poly {
  "worklet";
  const p: Poly = [], seg = 8;
  const corner = (cx: number, cy: number, a0: number) => { for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * (PI / 2); p.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); } };
  corner(x0 + w - r, y0 + r, -PI / 2);
  corner(x0 + w - r, y0 + h - r, 0);
  corner(x0 + r, y0 + h - r, PI / 2);
  corner(x0 + r, y0 + r, PI);
  return p;
}
function cubicTo(p: Poly, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, n: number) {
  "worklet";
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    p.push(a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3);
  }
}
export function quadPts(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, n: number): number[][] {
  "worklet";
  const out: number[][] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]); }
  return out;
}

/**
 * Clip a polygon to a convex one (Sutherland–Hodgman). The result keeps its direction, so a clipped hole stays a hole.
 */
export function clip(sub: Poly, cl: Poly): Poly {
  "worklet";
  const n = cl.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += cl[2 * i] * cl[2 * j + 1] - cl[2 * j] * cl[2 * i + 1]; }
  const sgn = area > 0 ? 1 : -1;
  let out = sub;
  for (let i = 0; i < n && out.length >= 6; i++) {
    const j = (i + 1) % n, ax = cl[2 * i], ay = cl[2 * i + 1], bx = cl[2 * j], by = cl[2 * j + 1], ux = bx - ax, uy = by - ay;
    const inp = out, m = inp.length / 2;
    out = [];
    for (let k = 0; k < m; k++) {
      const l = (k + 1) % m, px = inp[2 * k], py = inp[2 * k + 1], qx = inp[2 * l], qy = inp[2 * l + 1];
      const dp = sgn * (ux * (py - ay) - uy * (px - ax)), dq = sgn * (ux * (qy - ay) - uy * (qx - ax));
      if (dp >= 0) out.push(px, py);
      if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push(px + (qx - px) * t, py + (qy - py) * t); }
    }
  }
  return out;
}
export function clipShape(sh: Shape, cl: Poly): Shape {
  "worklet";
  const out: Shape = [];
  for (let i = 0; i < sh.length; i++) { const c = clip(sh[i], cl); if (c.length >= 6) out.push(c); }
  return out;
}

/** the outline of a pen line through points u, `half(i)` wide on each side, with round ends */
function outline(u: number[][], half: (i: number) => number): Poly {
  "worklet";
  const m = u.length, L: number[][] = [], R: number[][] = [];
  for (let i = 0; i < m; i++) {
    const q = u[i], a = u[Math.max(0, i - 1)], b = u[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = half(i);
    const x = (-(b[1] - a[1]) / l) * h, y = ((b[0] - a[0]) / l) * h;
    L.push([q[0] + x, q[1] + y]);
    R.unshift([q[0] - x, q[1] - y]);
  }
  const p: Poly = [];
  for (let i = 0; i < L.length; i++) p.push(L[i][0], L[i][1]);
  const cap = (from: number[], to: number[]) => {
    const cx = (from[0] + to[0]) / 2, cy = (from[1] + to[1]) / 2, rx = from[0] - cx, ry = from[1] - cy;
    for (let i = 1; i < 8; i++) { const a = (i / 8) * PI; p.push(cx + rx * Math.cos(a) + ry * Math.sin(a), cy + ry * Math.cos(a) - rx * Math.sin(a)); }
  };
  cap(L[L.length - 1], R[0]);
  for (let i = 0; i < R.length; i++) p.push(R[i][0], R[i][1]);
  cap(R[R.length - 1], L[0]);
  return p;
}

/** a pen stroke through some points: it swells in the middle and thins at the end. p = how much of it is drawn */
export function brush(pts: number[][], w: number, p = 1, end = 0.55): Poly | null {
  "worklet";
  if (p <= 0.02) return null;
  const s: number[][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i - 1] || pts[i], b = pts[i], c = pts[i + 1], d = pts[i + 2] || c, N = pts.length < 4 ? 24 : 14;
    for (let j = 0; j < N; j++) {
      const t = j / N, t2 = t * t, t3 = t2 * t;
      s.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)));
    }
  }
  s.push(pts[pts.length - 1]);
  const m = Math.max(2, Math.ceil(s.length * p)), last = s.length - 1;
  const half = (i: number) => {
    const t = i / last;
    return (w / 2) * (t < 0.35 ? 0.72 + 0.28 * Math.sin((t / 0.35) * 1.5708) : end + (1 - end) * (0.5 + 0.5 * Math.cos(((t - 0.35) / 0.65) * 3.1416)));
  };
  return outline(s.slice(0, m), half);
}
/** an even line with round ends, like an SVG stroke */
function line(pts: number[][], w: number): Poly { "worklet"; return outline(pts, () => w / 2); }

/* ---- the halo ---- */
/** a flat ring seen from a little above: rx, ry outside, w and wy the band */
function ring(rx: number, ry: number, w: number, wy: number): Shape { "worklet"; return [oval(0, 0, rx, ry, 64), oval(0, 0, rx - w, ry - wy, 48, true)]; }
const RING = ring(82, 36, 24, 16);
/** how far the halo's middle sits off his head, and where on the head, in degrees */
export const LIFT = 16, AT = 27;

/* ---- the body ---- */
export const CIRCLE: Poly = oval(BX, BY, BR, BR, 96);
/** the shadow side of the body, already cut to the circle */
const SHADE: Poly = (() => {
  const p: Poly = [60, 226];
  cubicTo(p, 60, 226, 96, 338, 176, 402, 300, 400, 24);
  cubicTo(p, 300, 400, 352, 399, 392, 380, 420, 344, 16);
  p.push(420, 460, 60, 460);
  return clip(p, CIRCLE);
})();

/* ---- the eyes ---- */
const EYE: [number, number, number][] = [[-37, 27, 82], [35, 23.5, 78]];
const SMILE_N = 30;
/** the same line cut into equal steps, so two outlines can be blended point by point */
function evenly(pts: number[][]): number[][] {
  const d = [0], out: number[][] = [];
  let j = 0;
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (let i = 0; i <= SMILE_N; i++) {
    const g = (d[d.length - 1] * i) / SMILE_N;
    while (j < d.length - 2 && d[j + 1] < g) j++;
    const u = (g - d[j]) / (d[j + 1] - d[j] || 1);
    out.push([0, 1].map((a) => pts[j][a] + (pts[j + 1][a] - pts[j][a]) * u));
  }
  return out;
}
/** upper (way -1) or lower (way 1) half of an open pill, left to right */
function pillHalf(x: number, w: number, h: number, way: number): number[][] {
  const q = w / 2, a = [[x - q, 0]];
  for (let i = 0; i <= 20; i++) { const g = (PI * i) / 20; a.push([x - Math.cos(g) * q, way * (h / 2 - q + Math.sin(g) * q)]); }
  a.push([x + q, 0]);
  return evenly(a);
}
/** upper and lower edge of the closed, smiling eye: a low, fine arch with round ends */
function arch(x: number, w: number, lift: number, mid: number, end: number): [number[][], number[][]] {
  const M = 40, P = Array.from({ length: M + 1 }, (_, i) => { const u = (i / M) * 2 - 1; return [x + (u * w) / 2, lift * (Math.pow(Math.abs(u), 2.1) - 0.5), (end + (mid - end) * Math.cos(u * 1.5)) / 2]; });
  const up: number[][] = [], low: number[][] = [];
  P.forEach((q, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(M, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = ((b[0] - a[0]) / l) * q[2], dy = ((b[1] - a[1]) / l) * q[2], tip = i === 0 ? -1 : i === M ? 1 : 0;
    for (let g = 0; g <= (tip ? 6 : 0); g++) {
      const v = tip ? (((tip < 0 ? g : 6 - g) / 6) * PI) / 2 : PI / 2, c = Math.cos(v) * tip, n = Math.sin(v);
      up.push([q[0] + dx * c + dy * n, q[1] + dy * c - dx * n]);
      low.push([q[0] + dx * c - dy * n, q[1] + dy * c + dx * n]);
    }
  });
  return [evenly(up), evenly(low)];
}
/** per eye: the open pill's upper and lower edge, then the smile's; flat lists so they travel to the UI thread cheaply */
const flat = (a: number[][]) => a.flat();
const SMILE: number[][][] = [
  [flat(pillHalf(-37, 27, 82, -1)), flat(pillHalf(-37, 27, 82, 1)), ...arch(-49, 58, 17, 13, 10.5).map(flat)],
  [flat(pillHalf(35, 23.5, 78, -1)), flat(pillHalf(35, 23.5, 78, 1)), ...arch(45, 53, 16.3, 12.4, 10).map(flat)],
];
/** the smile: his own pill eyes close into it. A cheek pushes the lower edge up first, then the lid comes down. k: 0 open, 1 closed */
function smileEyes(k: number, hs = 1): Shape {
  "worklet";
  const wide = smooth(k * 1.15), cheek = smooth(k * 1.5), lid = smooth((k - 0.22) / 0.78), n = SMILE_N + 1;
  const out: Shape = [];
  for (let e = 0; e < 2; e++) {
    const [up, low, up2, low2] = SMILE[e], p: Poly = [];
    for (let i = 0; i < n; i++) p.push(up[2 * i] + (up2[2 * i] - up[2 * i]) * wide, hs * (up[2 * i + 1] + (up2[2 * i + 1] - up[2 * i + 1]) * lid));
    for (let i = n - 2; i >= 1; i--) p.push(low[2 * i] + (low2[2 * i] - low[2 * i]) * wide, hs * (low[2 * i + 1] + (low2[2 * i + 1] - low[2 * i + 1]) * cheek));
    out.push(p);
  }
  return out;
}
/** a pill whose top is a slanted lid (worried or focused), drawn as the design's inset outline with a round 8-unit pen */
function lidEye(x: number, q: number, H: number, L: number): Poly {
  "worklet";
  const e = 4, top = -H / 2 + H * 0.2, ay = top - L + e, by = top + L + e, cy = H / 2 - q, p: Poly = [];
  const nl = Math.hypot(L, q - e), nx = L / nl, ny = -(q - e) / nl, phi = Math.atan2(ny, nx) + 2 * PI;
  const arc = (cx: number, cy0: number, r: number, a0: number, a1: number, n: number) => { for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; p.push(cx + r * Math.cos(a), cy0 + r * Math.sin(a)); } };
  p.push(x - q, cy);
  arc(x - q + e, ay, e, PI, phi, 6);
  arc(x + q - e, by, e, phi, 2 * PI, 6);
  arc(x, cy, q, 0, PI, 20);
  return p;
}
/** the eyes, in the face's own space (its middle is the face's centre) */
export function eyesOf(s: Pose): Shape {
  "worklet";
  const kind = s.eyes || "pill";
  if (kind === "smile") return smileEyes(s.k ?? 1, s.hs ?? 1);
  if (kind === "shut") return [line(quadPts(-56, -3, -38, 13, -20, -3, 14), 13), line(quadPts(18, -3, 35, 12, 52, -4, 14), 13)];
  const out: Shape = [];
  for (let i = 0; i < 2; i++) {
    const [x, w, h] = EYE[i], W = w * (1 + (s.wide || 0)), H = Math.max(w * 0.42, h * (s.h ?? 1) * (i ? s.h2 ?? 1 : 1)), q = W / 2;
    const L = s.lid && H > W ? ((i ? -1 : 1) * s.lid) / 2 : 0;
    out.push(L ? lidEye(x, q, H, L) : roundRect(x - q, -H / 2, W, H, Math.min(W, H) / 2));
  }
  return out;
}

/* ---- his whole figure ---- */
export interface Figure { body: Shape; shade: Shape; shadow: Shape; eyes: Shape; ringLow: Shape; ringTop: Shape }

/** HALO in a pose, without marks, in the 500-unit space (then `m`, e.g. a place on the screen) */
export function figure(s: Pose, at?: Mat): Figure {
  "worklet";
  const m = at ?? ID;   // not a default value: on the UI thread those can't see anything outside the function
  const sq = s.sq || 1, a = (AT * PI) / 180, d = BR - 9 + LIFT + (s.lift || 0);
  const M = mul(m, mul(mul(mul(move(BX, BY + BR - (s.hop || 0)), turnBy(s.tilt || 0)), size(1 / Math.sqrt(sq), sq)), move(-BX, -BY - BR)));
  const hat = (dx: number, dy: number) => mul(move(BX + Math.sin(a) * d + dx, BY - Math.cos(a) * d + dy), turnBy(AT + (s.tip || 0)));
  let shadow: Shape = [];
  if (s.hat !== false && (s.lift || 0) < 16) {
    const h = hat(-7, 14);
    shadow = apply(clipShape([...apply(RING, mul(h, move(0, 11))), ...apply(RING, h)], CIRCLE), M);
  }
  const on = s.hat !== false && s.hat !== "shadow", H = hat(0, 0);
  return {
    body: apply([CIRCLE], M),
    shade: apply([SHADE], M),
    shadow,
    eyes: apply(eyesOf(s), mul(M, move(BX + 5 + (s.ex || 0), BY - 12 + (s.ey || 0)))),
    ringLow: on ? apply(RING, mul(M, mul(H, move(0, 11)))) : [],
    ringTop: on ? apply(RING, mul(M, H)) : [],
  };
}

/* ---- the marks. p = how far each is drawn, t = seconds. Each mood draws in one colour ---- */
const QUESTION_PTS = [[-17, -20], [-10, -37], [9, -40], [19, -25], [8, -8], [0, 3], [0, 13]];
export function question(p: number, m: Mat): Shape {
  "worklet";
  const out: Shape = [], b = brush(QUESTION_PTS, 12, p, 0.75);
  if (b) out.push(b);
  if (p > 0.9) out.push(oval(0, 31, 6.8, 6.8, 24));
  return apply(out, m);
}
export const DROP: Poly = (() => {
  const p: Poly = [0, -21];
  cubicTo(p, 0, -21, 4, -9, 13, -1, 13, 9, 12);
  for (let i = 1; i < 16; i++) { const a = (i / 16) * PI; p.push(13 * Math.cos(a), 9 + 13 * Math.sin(a)); }
  p.push(-13, 9);
  cubicTo(p, -13, 9, -13, -1, -4, -9, 0, -21, 12);
  return p;
})();
export function starOf(x: number, y: number, r: number, n: number, w: number, p: number, turn: number, out: Shape) {
  "worklet";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + turn, k = i % 2 ? 0.78 : 1.06, b = brush([[x + Math.cos(a) * r * 0.5 * p, y + Math.sin(a) * r * 0.5 * p], [x + Math.cos(a) * r * k * p, y + Math.sin(a) * r * k * p]], w, p, 0.7);
    if (b) out.push(b);
  }
}
const TANGLE = [[60, 92], [84, 60], [122, 78], [112, 116], [70, 118], [58, 82], [98, 58], [130, 96], [96, 128], [54, 106], [76, 66], [120, 62], [128, 108], [84, 122], [66, 96], [104, 80], [116, 104], [88, 104], [90, 78], [126, 86], [120, 128], [96, 142], [110, 158], [100, 172], [112, 186]];

/** which colour each mood's marks use */
export const MARK_INK: Record<Mood, keyof Pal> = {
  hello: "mark", happy: "now", explaining: "now", quiet: "mark", listening: "cool", thinking: "mark", puzzled: "mark", worried: "cool", focus: "mark", pause: "cool",
};

/** the marks, as up to three layers (the sweat drops fade one by one), each with its opacity */
export function marks(mood: Mood, p: number, t: number): { shape: Shape; o: number }[] {
  "worklet";
  const one = (shape: Shape) => [{ shape, o: 1 }];
  const add = (out: Shape, b: Poly | null) => { if (b) out.push(b); };
  switch (mood) {
    case "hello": {
      const out: Shape = [];
      [[-64, 36], [-42, 50], [-20, 36]].forEach(([deg, l], i) => {
        const a = (deg * PI) / 180, q = (k: number) => [BX + Math.sin(a) * k, BY - Math.cos(a) * k];
        add(out, brush([q(BR + 24 + l), q(BR + 23 + l * 0.5), q(BR + 22)], 15, clamp1(p * 1.4 - i * 0.15), 0.4));
      });
      return one(out);
    }
    case "happy": {
      const out: Shape = [];
      starOf(86, 128, 25, 7, 6.5, clamp1(p * 1.5), 0.2, out);
      starOf(126, 72, 14, 6, 5, clamp1(p * 1.5 - 0.5), 0.5, out);
      return one(out);
    }
    case "explaining": {
      if (p < 0.05) return one([]);
      const out: Shape = [];
      add(out, brush([[0, -52], [0, 14]], 21, 1, 0.5));
      out.push(oval(0, 37, 9.5, 9.5, 24));
      return one(apply(out, mv(96, 118, -14 + wob(t, 5, 2), 0.4 + 0.6 * p)));
    }
    case "listening": {
      const out: Shape = [];
      [26, 56, 84, 50, 24].forEach((h, i) => {
        const k = p * h * (0.72 + 0.28 * Math.sin(t * 7.5 + i * 1.9) * Math.cos(t * 3.1 + i)), x = 12 + i * 15.5;
        add(out, brush([[x, 268 - k * 0.5], [x + 1, 268 + k * 0.5]], 8.5, 1, 0.8));
      });
      return one(out);
    }
    case "thinking": {
      const out: Shape = [];
      add(out, brush(TANGLE, 6.4, p, 0.8));
      if (p > 0.97) out.push(oval(118, 202, 5.5, 5.5, 20));
      return one(out);
    }
    case "puzzled":
      return one([...question(clamp1(p * 1.5), mv(108, 104, -12 + wob(t, 3, 3), 1.25)), ...question(clamp1(p * 1.5 - 0.5), mv(54, 158, -24 + wob(t + 1, 3, 3), 0.85))]);
    case "worried":
      return [[92, 176, 1.15, 0], [58, 214, 0.85, 0.4], [112, 122, 0.8, 0.7]].map(([x, y, s, d]) => {
        const u = t ? (t * 0.7 + d) % 1 : 0.35, o = Math.min(1, u * 5, (1 - u) * 3);
        return { shape: apply([DROP], mv(x - u * 7, y - 12 + u * 34, 16, s * (0.8 + 0.2 * Math.min(1, u * 4)))), o: Math.round(o * 100) / 100 };
      });
    case "focus": {
      const out: Shape = [];
      [[82, 214, 62, 0], [70, 262, 48, 0.45], [88, 312, 70, 0.75]].forEach(([x, y, l, d]) => {
        const u = t ? (t * 1.5 + d) % 1 : 0.4, k = t ? Math.sin(u * PI) : 1;
        add(out, brush([[x - u * 18 + 8, y], [x - u * 18 + 8 - l * k, y + 9 * k]], 9, k > 0.1 ? 1 : 0, 0.3));
      });
      return one(out);
    }
    case "pause": {
      const out: Shape = [];
      [[74, 0, 0.8], [104, 0.9, 1], [134, 1.7, 0.75]].forEach(([x, d, s]) => {
        const pts: number[][] = [];
        for (let i = 0; i < 6; i++) pts.push([x + Math.sin(i * 1.45 + d + t * 1.7) * 7.5, 146 - i * 15 * s - 4]);
        add(out, brush(pts, 8, p, 0.45));
      });
      return one(out);
    }
    default:
      return one([]);
  }
}

/* ---- the moods. Each gives the pose at a moment; `STILL` is the moment shown when nothing moves ---- */
export const STILL: Record<Mood, number> = { hello: 0.9, happy: 1.4, explaining: 1, quiet: 0, listening: 0.3, thinking: 2, puzzled: 1.1, worried: 0, focus: 0, pause: 0 };
/** how long one round of each mood takes (a loop that stops early stops on a round) */
export const ROUND: Record<Mood, number> = { hello: 2.4, happy: 5.4, explaining: 2.8, quiet: 5, listening: 4.4, thinking: 3.4, puzzled: 3, worried: 1 / 0.7, focus: 1 / 1.5, pause: (2 * PI) / 1.7 };

export function poseAt(mood: Mood, t: number): Pose {
  "worklet";
  switch (mood) {
    case "hello":
      return { h: blink(t), tilt: -4 + wob(t, 2.6, 3), tip: wob(t - 0.25, 2.6, 2.5), p: come(t, 2.4) };
    case "happy": {
      // he looks at you, his cheeks lift, his eyes close into a smile and he rises with it; a small chuckle, then he looks up again
      const u = t % 5.4, k = smooth((u - 0.15) / 0.5) * (1 - smooth((u - 4.45) / 0.35));
      const rise = (d: number) => { const v = u - 0.2 - d; return v < 0 ? 0 : 1 - Math.exp(-v * 7) * Math.cos(v * 13); };
      const laugh = (d: number) => { const v = (u - 1.75 - d) / 0.72; return v > 0 && v < 1 ? Math.sin(v * PI * 4) * Math.sin(v * PI) : 0; };
      return {
        eyes: "smile", k, ey: 3 * k, tilt: k * (4 + wob(t, 1.7, 2)), sq: 1 + k * (0.026 * rise(0) + wob(t, 3.4, 0.006)) + 0.016 * laugh(0),
        lift: k * (3 + 5 * (rise(0.09) - 1) + wob(t - 0.3, 3.4, 1.2)) + 3.5 * laugh(0.07), tip: k * wob(t - 0.35, 1.7, 2) - 2 * laugh(0.09),
        p: clamp1((u - 0.5) / 0.5) * (1 - clamp1((u - 4.1) / 0.3)),
      };
    }
    case "explaining": {
      const u = t % 2.8;
      return { h: blink(t), wide: 0.06, ex: 9, tilt: 3 + wob(t, 2.2, 1.5), sq: 1 + 0.03 * Math.sin(clamp1(u / 0.4) * PI), p: u < 2.3 ? pop(u / 0.35) : 1 - clamp1((u - 2.3) / 0.2) };
    }
    case "quiet":
      return { eyes: blink(t, 5, 3) < 1 ? "shut" : "pill", h: 0.72, ey: 6, sq: 1 + wob(t, 1.5, 0.009), p: 0 };
    case "listening":
      return { h: 1.06 * blink(t, 4.4, 3), wide: 0.12, ex: -16, tilt: -3 + wob(t, 1.8, 1.2), lift: 4 + wob(t, 7.5, 1.5), tip: -3, p: 1 };
    case "thinking":
      return { h: 0.86 * blink(t, 4, 3), ex: -24 + wob(t, 1.6, 4), ey: -20 + wob(t, 2.3, 3), tilt: -4, tip: 5, p: come(t, 3.4, 1.7, 0.8) };
    case "puzzled":
      return { h: 0.98 * blink(t), h2: 0.62, ex: -8, ey: -6, tilt: 10 + wob(t, 2, 1.5), tip: 6, p: come(t, 3) };
    case "worried":
      return { h: 0.86 * blink(t), lid: -15, ex: 5, ey: 2, sq: 0.975 + wob(t, 3, 0.006), tilt: wob(t, 17, 0.7), tip: 5, lift: -6, p: 1 };
    case "focus":
      return { h: 0.7 * blink(t, 5, 3.5), lid: 5, ex: 14, ey: 2, tilt: 8 + wob(t, 3, 0.8), tip: -6 + wob(t, 9, 1), p: 1 };
    case "pause":
      return { eyes: "shut", ey: 8, sq: 0.965 + wob(t, 1.7, 0.014), tilt: wob(t, 0.85, 1.6), tip: 4, lift: -5, p: 1 };
    default:
      return { p: 0 };
  }
}

/** the numbers two poses blend; anything else (which eyes) switches at once */
const REST: [keyof Pose, number][] = [["h", 1], ["h2", 1], ["wide", 0], ["lid", 0], ["k", 0], ["ex", 0], ["ey", 0], ["tilt", 0], ["tip", 0], ["lift", 0], ["sq", 1], ["hop", 0]];
export function between(a: Pose, b: Pose, u: number): Pose {
  "worklet";
  const s: Pose = { ...b } as Pose;
  for (let i = 0; i < REST.length; i++) {
    const [key, d] = REST[i];
    (s as Record<string, unknown>)[key] = lerp((a[key] as number | undefined) ?? d, (b[key] as number | undefined) ?? d, u);
  }
  return s;
}

/** 0: round pill, 1: pill with a lid, 2: smile, 3: shut */
function eyeClass(s: Pose): number { "worklet"; const e = s.eyes || "pill"; return e === "smile" ? 2 : e === "shut" ? 3 : s.lid ? 1 : 0; }

/**
 * The pose while one mood turns into the next (u: 0 to 1). Open pill eyes and the smile are one shape, so they morph;
 * any other change of eyes happens behind a quick blink.
 */
export function switchPose(a: Pose, b: Pose, u: number): Pose {
  "worklet";
  const e = smooth(u), s = between(a, b, e), ka = eyeClass(a), kb = eyeClass(b);
  if (ka === kb) return s;
  if ((ka === 0 && kb === 2) || (ka === 2 && kb === 0)) {
    s.eyes = "smile";
    s.k = lerp(ka === 2 ? a.k ?? 1 : 0, kb === 2 ? b.k ?? 1 : 0, e);
    s.hs = lerp(ka === 0 ? a.h ?? 1 : 1, kb === 0 ? b.h ?? 1 : 1, e);
    return s;
  }
  const first = u < 0.4, c = first ? u / 0.4 : (1 - u) / 0.6, from = first ? a : b;
  s.eyes = from.eyes; s.lid = from.lid || 0; s.h2 = from.h2 ?? 1; s.wide = from.wide || 0;
  if (from.eyes === "smile") s.k = Math.max(from.k ?? 1, c);
  else s.h = (from.h ?? 1) * (1 - 0.92 * c);
  return s;
}

/** an extra blink on top of a pose (bk: 0 open, 1 shut); only open pill eyes blink */
export function withBlink(s: Pose, bk: number): Pose {
  "worklet";
  if (bk <= 0 || eyeClass(s) > 1) return s;
  return { ...s, h: (s.h ?? 1) * (1 - 0.92 * bk) };
}

/* ---- the whole picture ---- */
/** the viewBox: with marks (56 px and up) the whole 500 x 460 space; smaller, a square around him */
export const BOX_BIG: [number, number, number, number] = [0, 0, 500, 460];
export const BOX_SMALL: [number, number, number, number] = [76, 72, 366, 366];
export const BIG = 56;

export interface Frame extends Figure { marks: { d: string; o: number }[] }

/** everything drawn for a mood at a moment, as path data. `still` keeps the eyes open enough for a picture */
export function frameOf(mood: Mood, s: Pose, t: number, withMarks: boolean): Record<string, string | number> {
  "worklet";
  const f = figure(s);
  const out: Record<string, string | number> = {
    body: toPath(f.body), shade: toPath(f.shade), shadow: toPath(f.shadow), eyes: toPath(f.eyes), ringLow: toPath(f.ringLow), ringTop: toPath(f.ringTop),
    m0: "", m1: "", m2: "", o0: 1, o1: 1, o2: 1,
  };
  if (withMarks) {
    const ms = marks(mood, s.p ?? 0, t);
    for (let i = 0; i < ms.length && i < 3; i++) { out["m" + i] = toPath(ms[i].shape); out["o" + i] = ms[i].o; }
  }
  return out;
}

/** the still picture of a mood (what shows with reduced motion, and in places that never move) */
export function stillPose(mood: Mood): Pose {
  "worklet";
  const s = poseAt(mood, STILL[mood]);
  return { ...s, h: Math.max(s.h ?? 1, 0.6) };
}
