import { frameOf, MOODS, poseAt, ROUND, STILL, stillPose, switchPose, withBlink, type Mood } from "../art";
import { HALO_GLYPH } from "../glyph";
import { palFor } from "../pal";
import { stopAt } from "../Round";
import { contrast } from "../../ui/color";
import { paletteFor, THEME_KEYS } from "../../ui/theme";

/** HALO's drawing: every mood, every moment, gives clean shapes, and he never stops on closed eyes. */
const clean = (f: Record<string, string | number>) => Object.values(f).every((v) => (typeof v === "number" ? Number.isFinite(v) : !/NaN|Infinity/.test(v)));

test("every mood draws clean shapes through two of its rounds, big and small", () => {
  for (const m of MOODS) {
    for (let t = 0; t < 2 * ROUND[m]; t += 0.137) {
      expect(clean(frameOf(m, poseAt(m, t), t, true))).toBe(true);
      expect(clean(frameOf(m, poseAt(m, t), t, false))).toBe(true);
    }
  }
});

test("the still picture of each mood has its eyes open (or shut on purpose when he rests)", () => {
  for (const m of MOODS) {
    const s = stillPose(m);
    if (m === "pause") expect(s.eyes).toBe("shut");
    else if (m === "happy") expect(s.eyes).toBe("smile");
    else expect(s.h ?? 1).toBeGreaterThanOrEqual(0.6);
    expect(frameOf(m, s, 0, true).body).toMatch(/^M/);
  }
});

test("switching between any two moods starts on the old one, ends on the new one and stays clean on the way", () => {
  const keys = ["h", "h2", "ex", "ey", "tilt", "tip", "lift", "sq"] as const;
  for (const a of MOODS) for (const b of MOODS) {
    const pa = poseAt(a, 1), pb = poseAt(b, 0.5);
    const end = switchPose(pa, pb, 1);
    for (const k of keys) expect(end[k] ?? (k === "sq" || k === "h" || k === "h2" ? 1 : 0)).toBeCloseTo(pb[k] ?? (k === "sq" || k === "h" || k === "h2" ? 1 : 0), 6);
    for (const u of [0, 0.1, 0.39, 0.41, 0.7, 1]) expect(clean(frameOf(b, switchPose(pa, pb, u), 0.5, true))).toBe(true);
  }
});

test("open eyes turn into the smile without a blink; other eyes change behind one", () => {
  const quiet = poseAt("quiet", 0), happy = { ...poseAt("happy", 1.4) };
  const mid = switchPose(quiet, happy, 0.5);
  expect(mid.eyes).toBe("smile");
  expect(mid.k).toBeGreaterThan(0.3);
  const pause = poseAt("pause", 0);
  const shut = switchPose(quiet, pause, 0.38);
  expect(shut.eyes ?? "pill").toBe("pill");
  expect(shut.h ?? 1).toBeLessThan(0.2);   // the old eyes close first
  expect(switchPose(quiet, pause, 0.6).eyes).toBe("shut");
});

test("an extra blink only closes open pill eyes", () => {
  expect(withBlink(poseAt("hello", 0.9), 1).h).toBeLessThan(0.1);
  expect(withBlink(poseAt("happy", 1.4), 1)).toEqual(poseAt("happy", 1.4));
});

test("his clock stops on a still moment: small faces at it, big ones after about 12 s on a round, busy ones never", () => {
  for (const m of MOODS) {
    if (m === "listening" || m === "thinking") { expect(stopAt(m, 0, true)).toBeGreaterThan(1000); continue; }
    expect(stopAt(m, 0, false)).toBe(STILL[m]);
    const big = stopAt(m, 0, true);
    expect(big).toBeGreaterThanOrEqual(12);
    const n = (big - STILL[m]) / ROUND[m];
    expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9);
    const s = poseAt(m, big);
    if (m !== "pause" && s.eyes !== "smile") expect(s.h ?? 1).toBeGreaterThanOrEqual(0.6);
  }
  expect(stopAt("happy", 0.75, true)).toBeGreaterThanOrEqual(12.75);
});

test("the small outline for the phone is HALO", () => {
  expect(HALO_GLYPH.outline).toMatch(/^M[\d. ]+a/);
  expect(HALO_GLYPH.halo).toMatchObject({ rotate: 27 });
});

test("Pitch black greys the app, never HALO: he wears the same colours as in Dark, in every theme", () => {
  for (const theme of THEME_KEYS) {
    for (const onHero of [false, true]) expect(palFor(theme, "black", onHero)).toEqual(palFor(theme, "dark", onHero));
    expect(contrast(palFor(theme, "black").body, paletteFor(theme, "black").bg)).toBeGreaterThan(7);
  }
});

test("every mood has a still moment and a round", () => {
  const all: Mood[] = ["hello", "happy", "explaining", "quiet", "listening", "thinking", "puzzled", "worried", "focus", "pause"];
  expect(MOODS).toEqual(all);
  for (const m of all) { expect(STILL[m]).toBeGreaterThanOrEqual(0); expect(ROUND[m]).toBeGreaterThan(0); }
});
