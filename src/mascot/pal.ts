import { hueOf, turn } from "../ui/color";
import { THEMES, type Mode, type ThemeKey } from "../ui/theme";
import { BP, type Pal } from "./art";

const cache = new Map<string, Pal>();

/**
 * HALO's colours for a surface: dark teal on light surfaces, mint on the dark header and in both dark modes. Pitch black
 * greys the app, never him. Another colour theme turns his teal to its own hue (same lightness, so the same contrast);
 * the halo stays apricot.
 */
export function palFor(theme: ThemeKey, mode: Mode, onHero?: boolean): Pal {
  const kind = onHero || mode !== "light" ? "dark" : "light";
  const key = `${theme}.${kind}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const base = BP[kind];
  let out = base;
  if (theme !== "teal") {
    const deg = hueOf(THEMES[theme].light.primary) - hueOf(THEMES.teal.light.primary);
    out = { ...base, body: turn(base.body, deg), low: turn(base.low, deg), eye: turn(base.eye, deg), mark: turn(base.mark, deg), cool: turn(base.cool, deg) };
  }
  cache.set(key, out);
  return out;
}
