/*
  HALO design tokens: Calm Teal, from the approved prototype design, and five more colour themes built from it.
  Three modes: light, dark (teal-charcoal, tonal surfaces) and pitch black (AMOLED black, monochrome).
  Screens only read tokens, so a theme is just another `Palette` per mode.
*/

import { alpha, hueOf, mix, turn } from "./color";

export type Mode = "light" | "dark" | "black";

export interface Palette {
  bg: string; surface: string; surfaceTint: string; surfaceSunk: string;
  ink: string; ink2: string; ink3: string; line: string; lineStrong: string;
  primary: string; primaryPress: string; onPrimary: string; primarySoft: string; onPrimarySoft: string;
  accent: string; accentStrong: string; onAccent: string; accentSoft: string; onAccentSoft: string;
  neutralSoft: string; onNeutralSoft: string;
  heroA: string; heroB: string; onHero: string; onHero2: string;
  chartDone: string; chartPlan: string;
  typeFocus: string; typeRoutine: string; typeLearning: string; typeFixed: string;
  mascot: string; scrim: string;
  /** the soft brand light behind the focus screen's dial */
  glow: string;
  /** a pale brand panel kept pale in every mode (the snackbar in the dark modes), its text and its action */
  pale: string; onPale: string; paleAction: string;
  /** the accent, light enough for a small action on the dark header */
  accentPale: string;
  /** the focus dial's arc: a break, and a focus round (from, to) */
  arcBreak: [string, string]; arcFocus: [string, string];
  /** the focus screen's background on a break (top, middle, bottom) */
  rest: [string, string, string];
  /** status chips: "On track" (never red, so a red theme makes it neutral), and "At risk" on the dark header */
  okSoft: string; onOkSoft: string; riskHero: string; onRiskHero: string;
  /** dark modes are flat: hairlines instead of shadows */
  flat: boolean;
}

const light: Palette = {
  bg: "#F1F7F7", surface: "#FFFFFF", surfaceTint: "#DCEDEC", surfaceSunk: "#E6F0EF",
  ink: "#0E2A2E", ink2: "#4A6466", ink3: "#546E70", line: "#D5E4E3", lineStrong: "#6F8F8D",   // ink3 (hints): at least 4.5:1 on every light surface
  primary: "#17797A", primaryPress: "#0F5A5B", onPrimary: "#FFFFFF", primarySoft: "#DCEDEC", onPrimarySoft: "#0F5A5B",
  accent: "#FF9F6B", accentStrong: "#D9692B", onAccent: "#0E2A2E", accentSoft: "#FFE6D5", onAccentSoft: "#7A3510",
  neutralSoft: "#E6ECEC", onNeutralSoft: "#4A6466",
  heroA: "#12393E", heroB: "#174650", onHero: "#FFFFFF", onHero2: "#BFE3E1",
  chartDone: "#0F5A5B", chartPlan: "#469C99",
  typeFocus: "#17797A", typeRoutine: "#5FC1BE", typeLearning: "#7E96CF", typeFixed: "#A9BDBB",
  mascot: "#5FC1BE", scrim: "rgba(14, 42, 46, 0.45)",
  glow: "#5FC1BE", pale: "#DCEDEC", onPale: "#0E2A2E", paleAction: "#0F5A5B", accentPale: "#FFC29E",
  arcBreak: ["#7BD0CD", "#17797A"], arcFocus: ["#FFC29E", "#FF9F6B"], rest: ["#FFFFFF", "#E6F3F2", "#D3E9E7"],
  okSoft: "#DCEDEC", onOkSoft: "#0F5A5B", riskHero: "rgba(255, 159, 107, 0.22)", onRiskHero: "#FFD7C2",
  flat: false,
};

/**
  Dark: a calm teal-charcoal, not pure black (research 2026-12-04: Material dark theme, dark-mode practice).
  Depth comes from lighter surfaces (page < card < tint), not shadows; the brand colours are softened so they don't
  vibrate on dark; text is off-white with three steps of emphasis. Every text pair is at least 4.5:1 (hints 6:1).
*/
const dark: Palette = {
  ...light,
  bg: "#0F1515", surface: "#182121", surfaceTint: "#1F2B2B", surfaceSunk: "#121A1A",
  ink: "#E3ECEB", ink2: "#AEBFBD", ink3: "#8FA19F", line: "#263231", lineStrong: "#647572",
  primary: "#6CCBC7", primaryPress: "#5AB9B5", onPrimary: "#00201F", primarySoft: "#173434", onPrimarySoft: "#A6E2DF",
  accent: "#FFB088", accentStrong: "#FFA477", onAccent: "#2A1408", accentSoft: "#33251C", onAccentSoft: "#FFCBAE",
  neutralSoft: "#1F2828", onNeutralSoft: "#BAC8C6",
  heroA: "#12302F", heroB: "#173B3A", onHero: "#ECF3F2", onHero2: "#A6DCD9",
  chartDone: "#6CCBC7", chartPlan: "#2F6F6C",
  typeFocus: "#4FB3AF", typeRoutine: "#7FD3D0", typeLearning: "#93A8DD", typeFixed: "#566F6C",
  mascot: "#6CCBC7", scrim: "rgba(0, 0, 0, 0.6)", rest: ["#24433F", "#172B2D", "#0E1B1D"], okSoft: "#173434", onOkSoft: "#A6E2DF", flat: true,
};

/**
  Pitch black: AMOLED black, monochrome greys, flat; one warm accent stays for "now", "next" and listening.
  Its values are written out in full (it used to borrow Dark's), so changing Dark never changes it.
*/
const black: Palette = {
  ...light,
  bg: "#000000", surface: "#0B0B0B", surfaceTint: "#121414", surfaceSunk: "#050606",
  ink: "#E6EDEC", ink2: "#A3B1AF", ink3: "#7F8E8C", line: "#1D2121", lineStrong: "#5A6564",   // outlines of controls: at least 3:1 on every surface
  primary: "#E8ECEC", primaryPress: "#E8ECEC", onPrimary: "#0A0A0A", primarySoft: "#171919", onPrimarySoft: "#E3E8E8",
  accentStrong: "#FF9F6B", accentSoft: "#221309", onAccentSoft: "#FFC29E",
  neutralSoft: "#141717", onNeutralSoft: "#B6C3C1",
  heroA: "#000000", heroB: "#000000", onHero: "#E6EDEC", onHero2: "#9FDCD9",
  chartDone: "#E8ECEC", chartPlan: "#5C6363",
  typeFixed: "#4F6967", mascot: "#C9D0D0", scrim: "rgba(0, 0, 0, 0.7)", okSoft: "#171919", onOkSoft: "#E3E8E8", flat: true,
};

/** Calm Teal's three modes (the screens before the plan has loaded use these). */
export const PALETTES: Record<Mode, Palette> = { light, dark, black };

/* ---- Colour themes ---- */

export type ThemeKey = "teal" | "vigil" | "dusk" | "forest" | "ember" | "ocean";

interface Accent { accent: string; strong: string; on: string; soft: string; onSoft: string }
interface Seed {
  name: string; note: string;
  /** the OKLCH hue the greys lean toward (the primary's hue if left out), and how strongly (1 = as Calm Teal's) */
  tint?: number; tintK?: number;
  light: { primary: string; press: string; soft: string; onSoft: string; heroA: string; heroB: string; plan: string; mascot: string };
  dark: { primary: string; on: string; onSoft: string; plan: string; mascot: string; heroA?: string; heroB?: string };
  /** a theme whose primary sits near apricot gets its own accent; "Needs a look" keeps its words either way */
  accent?: { light: Accent; dark: Accent };
  /** a red primary: "On track" turns a warm neutral instead, so a good status is never red */
  neutralOk?: boolean;
}

const TEAL = hueOf(light.primary);

/**
  A theme from a few hand-picked colours (the prototype's themes, 2026-11-26): the brand colours are set, and every
  grey is Calm Teal's grey turned to the theme's hue, so lightness (and contrast) stays as Calm Teal's.
*/
function build(t: Seed): Record<"light" | "dark", Palette> {
  const brand = hueOf(t.light.primary) - TEAL;
  const g = (x: string) => turn(x, (t.tint ?? hueOf(t.light.primary)) - TEAL, t.tintK);
  const b = (x: string) => turn(x, brand);
  // "Learning" keeps its blue unless the theme's own colour is a blue too; then it turns along with the theme
  const near = Math.abs(((hueOf(light.typeLearning) - hueOf(t.light.primary) + 540) % 360) - 180) < 45;
  const learn = (x: string) => (near ? b(x) : x);
  const L = t.light, D = t.dark, la = t.accent?.light, da = t.accent?.dark;
  const acc = (a: Accent | undefined, base: Palette) => a
    ? { accent: a.accent, accentStrong: a.strong, onAccent: a.on, accentSoft: a.soft, onAccentSoft: a.onSoft, accentPale: mix(a.accent, "#FFFFFF", 0.35) }
    : { accent: base.accent, accentStrong: base.accentStrong, onAccent: base.onAccent, accentSoft: base.accentSoft, onAccentSoft: base.onAccentSoft, accentPale: base.accentPale };
  const lightAcc = acc(la, light);
  const arcFocus: [string, string] = [lightAcc.accentPale, lightAcc.accent];
  const arcBreak: [string, string] = [mix(L.mascot, "#FFFFFF", 0.15), L.primary];
  const lt: Palette = {
    ...light,
    bg: g(light.bg), surfaceTint: g(light.surfaceTint), surfaceSunk: g(light.surfaceSunk),
    ink: g(light.ink), ink2: g(light.ink2), ink3: g(light.ink3), line: g(light.line), lineStrong: g(light.lineStrong),
    primary: L.primary, primaryPress: L.press, onPrimary: "#FFFFFF", primarySoft: L.soft, onPrimarySoft: L.onSoft,
    ...lightAcc,
    neutralSoft: g(light.neutralSoft), onNeutralSoft: g(light.onNeutralSoft),
    heroA: L.heroA, heroB: L.heroB, onHero2: b(light.onHero2),
    chartDone: L.press, chartPlan: L.plan,
    typeFocus: L.primary, typeRoutine: L.mascot, typeLearning: learn(light.typeLearning), typeFixed: g(light.typeFixed),
    mascot: L.mascot, scrim: alpha(g(light.ink), 0.45),
    glow: L.mascot, pale: L.soft, onPale: g(light.ink), paleAction: L.press,
    arcBreak, arcFocus, rest: ["#FFFFFF", g(light.rest[1]), g(light.rest[2])],
    riskHero: alpha(lightAcc.accent, 0.22), onRiskHero: mix(lightAcc.accent, "#FFFFFF", 0.55),
  };
  lt.okSoft = t.neutralOk ? lt.neutralSoft : lt.primarySoft;
  lt.onOkSoft = t.neutralOk ? lt.onNeutralSoft : lt.onPrimarySoft;
  const dk: Palette = {
    ...dark,
    bg: g(dark.bg), surface: g(dark.surface), surfaceTint: g(dark.surfaceTint), surfaceSunk: g(dark.surfaceSunk),
    ink: g(dark.ink), ink2: g(dark.ink2), ink3: g(dark.ink3), line: g(dark.line), lineStrong: g(dark.lineStrong),
    primary: D.primary, primaryPress: mix(D.primary, "#000000", 0.1), onPrimary: D.on, primarySoft: b(dark.primarySoft), onPrimarySoft: D.onSoft,
    ...acc(da, dark),
    neutralSoft: g(dark.neutralSoft), onNeutralSoft: g(dark.onNeutralSoft),
    heroA: D.heroA ?? b(dark.heroA), heroB: D.heroB ?? b(dark.heroB), onHero: g(dark.onHero), onHero2: b(dark.onHero2),
    chartDone: D.primary, chartPlan: D.plan,
    typeFocus: mix(D.primary, "#000000", 0.12), typeRoutine: b(dark.typeRoutine), typeLearning: learn(dark.typeLearning), typeFixed: g(dark.typeFixed),
    mascot: D.mascot,
    glow: L.mascot, pale: L.soft, onPale: lt.ink, paleAction: L.press,
    arcBreak, arcFocus, rest: [b(dark.rest[0]), b(dark.rest[1]), b(dark.rest[2])],
    riskHero: lt.riskHero, onRiskHero: lt.onRiskHero,
  };
  dk.okSoft = t.neutralOk ? dk.neutralSoft : dk.primarySoft;
  dk.onOkSoft = t.neutralOk ? dk.onNeutralSoft : dk.onPrimarySoft;
  return { light: lt, dark: dk };
}

const SEEDS: Record<Exclude<ThemeKey, "teal">, Seed> = {
  vigil: { name: "Vigil", note: "Bone white, crimson and charcoal, with gold. Made for the hooded mascot.", tint: 60, tintK: 0.45, neutralOk: true,
    light: { primary: "#A8232B", press: "#861B22", soft: "#F5E4E3", onSoft: "#6B1218", heroA: "#1E1A1B", heroB: "#2E2627", plan: "#D98A8E", mascot: "#E0797F" },
    dark: { primary: "#F28B8F", on: "#2A0A0C", onSoft: "#F8C9CB", plan: "#8A3A3F", mascot: "#F28B8F", heroA: "#221C1D", heroB: "#2B2425" },
    accent: {
      light: { accent: "#E3A83B", strong: "#B7791F", on: "#2A1A05", soft: "#F6EBD6", onSoft: "#5E3D0A" },
      dark: { accent: "#E8B04A", strong: "#F0BE5E", on: "#2A1A05", soft: "#2E2416", onSoft: "#F3D49A" },
    } },
  dusk: { name: "Dusk", note: "Indigo evening. Good for night owls.",
    light: { primary: "#4F4AC2", press: "#3B379A", soft: "#E6E5F8", onSoft: "#2E2A7A", heroA: "#22205A", heroB: "#2E2A75", plan: "#8682DD", mascot: "#8F8BEA" },
    dark: { primary: "#A9A6F5", on: "#14123A", onSoft: "#CFCDFA", plan: "#4D4A9E", mascot: "#8F8BEA" } },
  forest: { name: "Forest", note: "Sage green. Grounded and quiet.",
    light: { primary: "#2E7253", press: "#225A41", soft: "#DDEDE3", onSoft: "#1C4A35", heroA: "#173A2B", heroB: "#1F4D39", plan: "#6BAA88", mascot: "#7CC79F" },
    dark: { primary: "#7CC79F", on: "#062014", onSoft: "#B5E2C9", plan: "#3B7A59", mascot: "#7CC79F" } },
  ember: { name: "Ember", note: "Warm terracotta. Energetic, with a teal accent.", tintK: 0.7,
    light: { primary: "#B04E28", press: "#8F3E1F", soft: "#F7E4DA", onSoft: "#6E2E15", heroA: "#4A2416", heroB: "#5E2E1B", plan: "#DA8B67", mascot: "#F4A27E" },
    dark: { primary: "#F4A27E", on: "#2A1208", onSoft: "#F9CDB7", plan: "#9A4F2E", mascot: "#F4A27E" },
    accent: {
      light: { accent: "#6FC3D1", strong: "#1C7A8C", on: "#06262B", soft: "#D9EEF2", onSoft: "#0F4A55" },
      dark: { accent: "#6FC3D1", strong: "#6FC3D1", on: "#062226", soft: "#14292C", onSoft: "#A8E0E9" },
    } },
  ocean: { name: "Ocean", note: "Deep blue. Clear and professional.",
    light: { primary: "#1D5FA6", press: "#164A82", soft: "#DDE8F5", onSoft: "#123D6B", heroA: "#0F2A4A", heroB: "#15375F", plan: "#6E9FD6", mascot: "#74ACE6" },
    dark: { primary: "#74ACE6", on: "#06182B", onSoft: "#B6D3F2", plan: "#2F5F94", mascot: "#74ACE6" } },
};

export interface Theme { key: ThemeKey; name: string; note: string; light: Palette; dark: Palette }

/** Every theme, in the order the picker shows them. Pitch black is the same in all of them. */
export const THEMES: Record<ThemeKey, Theme> = {
  teal: { key: "teal", name: "Calm Teal", note: "The original. Calm and focused.", light, dark },
  ...(Object.fromEntries((Object.keys(SEEDS) as Exclude<ThemeKey, "teal">[]).map((k) => [k, { key: k, name: SEEDS[k].name, note: SEEDS[k].note, ...build(SEEDS[k]) }])) as Record<Exclude<ThemeKey, "teal">, Theme>),
};
export const THEME_KEYS = Object.keys(THEMES) as ThemeKey[];
export const isTheme = (x: unknown): x is ThemeKey => typeof x === "string" && x in THEMES;

/** The palette for a theme and mode. Pitch black stays monochrome whatever the theme. */
export const paletteFor = (theme: ThemeKey, mode: Mode): Palette => (mode === "black" ? black : (THEMES[theme] ?? THEMES.teal)[mode]);

/** Type scale (px = dp). Plus Jakarta Sans. */
export const type = {
  display: { fontSize: 30, lineHeight: 36, fontFamily: "PlusJakartaSans_800ExtraBold" },
  title: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold" },
  heading: { fontSize: 19, lineHeight: 25, fontFamily: "PlusJakartaSans_700Bold" },
  subhead: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_700Bold" },
  body: { fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium" },
  small: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  numeral: { fontSize: 40, lineHeight: 44, fontFamily: "PlusJakartaSans_800ExtraBold" },
} as const;

/** 4-point spacing steps. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, screen: 20 } as const;
export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, full: 999 } as const;
/** Minimum touch target: 48 dp (QA decision 6: chips and small buttons are 48 dp tall, not 36). */
export const TOUCH = 48;
export const motion = { fast: 120, base: 220, slow: 340 } as const;
