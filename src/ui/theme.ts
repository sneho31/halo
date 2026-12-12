/*
  HALO design tokens: Calm Teal, from the approved prototype design.
  Three modes: light, dark (AMOLED black with a flat teal header) and pitch black (monochrome).
  Other themes (Dusk, Forest, Ember, Ocean) plug in later by adding a `Palette` per mode; screens only read tokens.
*/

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
  /** dark modes are flat: hairlines instead of shadows */
  flat: boolean;
}

const light: Palette = {
  bg: "#F1F7F7", surface: "#FFFFFF", surfaceTint: "#DCEDEC", surfaceSunk: "#E6F0EF",
  ink: "#0E2A2E", ink2: "#4A6466", ink3: "#587173", line: "#D5E4E3", lineStrong: "#6F8F8D",
  primary: "#17797A", primaryPress: "#0F5A5B", onPrimary: "#FFFFFF", primarySoft: "#DCEDEC", onPrimarySoft: "#0F5A5B",
  accent: "#FF9F6B", accentStrong: "#D9692B", onAccent: "#0E2A2E", accentSoft: "#FFE6D5", onAccentSoft: "#7A3510",
  neutralSoft: "#E6ECEC", onNeutralSoft: "#4A6466",
  heroA: "#12393E", heroB: "#174650", onHero: "#FFFFFF", onHero2: "#BFE3E1",
  chartDone: "#0F5A5B", chartPlan: "#469C99",
  typeFocus: "#17797A", typeRoutine: "#5FC1BE", typeLearning: "#7E96CF", typeFixed: "#A9BDBB",
  mascot: "#5FC1BE", scrim: "rgba(14, 42, 46, 0.45)", flat: false,
};

/** AMOLED black, flat. Text is off-white (not #FFF) to avoid halation for people with astigmatism. */
const dark: Palette = {
  ...light,
  bg: "#000000", surface: "#0B0B0B", surfaceTint: "#121414", surfaceSunk: "#050606",
  ink: "#E6EDEC", ink2: "#A3B1AF", ink3: "#7F8E8C", line: "#1D2121", lineStrong: "#4A5554",
  primary: "#5FC1BE", primaryPress: "#4DB0AD", onPrimary: "#00201F", primarySoft: "#0D2223", onPrimarySoft: "#9FDCD9",
  accentStrong: "#FF9F6B", accentSoft: "#221309", onAccentSoft: "#FFC29E",
  neutralSoft: "#141717", onNeutralSoft: "#B6C3C1",
  heroA: "#0D2C2F", heroB: "#0D2C2F", onHero: "#E6EDEC", onHero2: "#9FDCD9",
  chartDone: "#5FC1BE", chartPlan: "#2E7472",
  typeFixed: "#4F6967", scrim: "rgba(0, 0, 0, 0.7)", flat: true,
};

/** Pitch black: monochrome greys; one warm accent stays for "now", "next" and listening (time-critical signals). */
const black: Palette = {
  ...dark,
  primary: "#E8ECEC", primaryPress: "#E8ECEC", onPrimary: "#0A0A0A", primarySoft: "#171919", onPrimarySoft: "#E3E8E8",
  heroA: "#000000", heroB: "#000000", chartDone: "#E8ECEC", chartPlan: "#5C6363", mascot: "#C9D0D0",
};

export const PALETTES: Record<Mode, Palette> = { light, dark, black };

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
