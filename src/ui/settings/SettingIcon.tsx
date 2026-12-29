import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { mix } from "../color";
import { THEMES } from "../theme";
import { useTheme } from "../ThemeProvider";

/**
 * The icons on the You page: a white glyph on a coloured tile, one soft colour per setting, as on a phone's own
 * settings screen. The HALO tile takes the theme colour and shows him. Glyphs: Solar icon set ("Bold" style) by 480 Design,
 * CC BY 4.0, taken from the react-native-solar-icons package (MIT).
 */
export type SettingKind = "day" | "fixed" | "calendar" | "plans" | "remind" | "focus" | "halo" | "ai" | "look" | "backup" | "app";

const TILE: Record<Exclude<SettingKind, "halo">, string> = {
  day: "#5A62B5",    // night indigo
  fixed: "#3F86A8",  // calm blue (not red: nothing is wrong here)
  calendar: "#4F78D1", // cornflower: the outside calendar, set apart from the user's own fixed times
  plans: "#5A62B5",  // night indigo, like the day it shapes
  remind: "#D9844A", // soft orange
  focus: "#3E9A78",  // green
  ai: "#8A6CC4",     // violet
  look: "#C7608E",   // rose
  backup: "#3C93A6", // sea blue
  app: "#5F7C88",    // slate: the app itself, not a setting
};

type Part = { d: string; eo?: boolean };
const GLYPH: Record<Exclude<SettingKind, "halo">, Part[]> = {
  day: [
    { eo: true, d: "M18 2.75a.75.75 0 0 1 0-1.5h4a.75.75 0 0 1 .53 1.28l-2.72 2.72H22a.75.75 0 0 1 0 1.5h-4a.75.75 0 0 1-.53-1.28l2.72-2.72zm-4.5 6a.75.75 0 0 1 0-1.5h3a.75.75 0 0 1 .53 1.28l-1.72 1.72h1.19a.75.75 0 0 1 0 1.5h-3a.75.75 0 0 1-.53-1.28l1.72-1.72z" },
    { d: "M12 22c5.523 0 10-4.477 10-10 0-.463-.694-.54-.933-.143a6.5 6.5 0 1 1-8.924-8.924C12.54 2.693 12.463 2 12 2 6.477 2 2 6.477 2 12s4.477 10 10 10" },
  ],
  fixed: [
    { d: "M7.75 2.5a.75.75 0 0 0-1.5 0v1.58c-1.44.115-2.384.397-3.078 1.092-.695.694-.977 1.639-1.093 3.078h19.842c-.116-1.44-.398-2.384-1.093-3.078-.694-.695-1.639-.977-3.078-1.093V2.5a.75.75 0 0 0-1.5 0v1.513C15.585 4 14.839 4 14 4h-4c-.839 0-1.585 0-2.25.013z" },
    { eo: true, d: "M22 12v2c0 3.771 0 5.657-1.172 6.828S17.771 22 14 22h-4c-3.771 0-5.657 0-6.828-1.172S2 17.771 2 14v-2c0-.839 0-1.585.013-2.25h19.974C22 10.415 22 11.161 22 12m-5.5 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3" },
  ],
  // a calendar with a tick: events HALO plans around
  calendar: [
    { d: "M7.75 2.5a.75.75 0 0 0-1.5 0v1.58c-1.44.115-2.384.397-3.078 1.092-.695.694-.977 1.639-1.093 3.078h19.842c-.116-1.44-.398-2.384-1.093-3.078-.694-.695-1.639-.977-3.078-1.093V2.5a.75.75 0 0 0-1.5 0v1.513C15.585 4 14.839 4 14 4h-4c-.839 0-1.585 0-2.25.013z" },
    { eo: true, d: "M22 12v2c0 3.771 0 5.657-1.172 6.828S17.771 22 14 22h-4c-3.771 0-5.657 0-6.828-1.172S2 17.771 2 14v-2c0-.839 0-1.585.013-2.25h19.974C22 10.415 22 11.161 22 12m-6.47 1.47a.75.75 0 0 1 0 1.06l-4 4a.75.75 0 0 1-1.06 0l-2-2a.75.75 0 1 1 1.06-1.06L11 16.94l3.47-3.47a.75.75 0 0 1 1.06 0" },
  ],
  // two sliders: how HALO plans (drawn for HALO in the same bold style)
  plans: [
    { eo: true, d: "M15.75 3a3.25 3.25 0 0 1 3.15 2.5H21a1 1 0 1 1 0 2h-2.1a3.25 3.25 0 0 1-6.3 0H3a1 1 0 0 1 0-2h9.6A3.25 3.25 0 0 1 15.75 3m0 2.25a1 1 0 1 0 0 2 1 1 0 0 0 0-2M8.25 14.25a3.25 3.25 0 0 1 3.15 2.5H21a1 1 0 1 1 0 2h-9.6a3.25 3.25 0 0 1-6.3 0H3a1 1 0 1 1 0-2h2.1a3.25 3.25 0 0 1 3.15-2.5m0 2.25a1 1 0 1 0 0 2 1 1 0 0 0 0-2" },
  ],
  remind: [
    { d: "M8.352 20.242A4.63 4.63 0 0 0 12 22a4.630 4.630 0 0 0 3.648-1.758 27.2 27.2 0 0 1-7.296 0" },
    { eo: true, d: "M18.75 9.704V9c0-3.866-3.023-7-6.75-7S5.25 5.134 5.25 9v.704c0 .845-.24 1.671-.692 2.374L3.45 13.801c-1.011 1.574-.239 3.713 1.52 4.21a25.8 25.8 0 0 0 14.06 0c1.759-.497 2.531-2.636 1.52-4.21l-1.108-1.723a4.4 4.4 0 0 1-.693-2.374M12 5.25a.75.75 0 0 1 .75.75v4a.75.75 0 0 1-1.5 0V6a.75.75 0 0 1 .75-.75" },
  ],
  focus: [
    { eo: true, d: "M12 22a9 9 0 1 0 0-18 9 9 0 0 0 0 18m0-13.75a.75.75 0 0 1 .75.75v4a.75.75 0 0 1-1.5 0V9a.75.75 0 0 1 .75-.75M9.25 2a.75.75 0 0 1 .75-.75h4a.75.75 0 0 1 0 1.5h-4A.75.75 0 0 1 9.25 2" },
  ],
  ai: [
    { d: "M10.577 8.704C11.21 7.568 11.527 7 12 7s.79.568 1.423 1.704l.164.294c.18.323.27.484.41.59.14.107.316.147.665.226l.318.072c1.23.278 1.845.417 1.991.888.147.47-.273.96-1.111 1.941l-.217.254c-.238.278-.357.418-.41.59-.055.172-.037.358 0 .73l.032.338c.127 1.308.19 1.962-.193 2.253-.383.29-.958.026-2.110-.504l-.298-.138c-.327-.15-.49-.226-.664-.226-.173 0-.337.076-.664.226l-.298.138c-1.152.53-1.727.795-2.11.504-.383-.29-.32-.945-.193-2.253l.032-.338c.037-.372.055-.558 0-.73-.053-.172-.172-.312-.41-.59l-.217-.254c-.838-.98-1.258-1.47-1.111-1.941.146-.47.76-.61 1.99-.888l.319-.072c.35-.08.524-.119.665-.225.14-.107.23-.268.41-.59z" },
    { eo: true, d: "M12 1.25a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0V2a.75.75 0 0 1 .75-.75m6.53 4.22a.75.75 0 0 1 0 1.06l-.343.343a.75.75 0 0 1-1.06-1.06l.343-.343a.75.75 0 0 1 1.06 0m-13.06 0a.75.75 0 0 1 1.06 0l.344.343a.75.75 0 0 1-1.061 1.06L5.47 6.530a.75.75 0 0 1 0-1.06M1.25 12a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 0 1.5H2a.75.75 0 0 1-.75-.75m18 0a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1-.75-.75M6.873 17.127a.75.75 0 0 1 0 1.06l-.343.343a.75.75 0 0 1-1.06-1.06l.343-.343a.75.75 0 0 1 1.06 0m10.253 0a.75.75 0 0 1 1.061 0l.343.343a.75.75 0 0 1-1.06 1.06l-.343-.343a.75.75 0 0 1 0-1.06M12 19.25a.75.75 0 0 1 .75.75v2a.75.75 0 0 1-1.5 0v-2a.75.75 0 0 1 .75-.75" },
  ],
  // a phone with a down arrow: the app's version and its updates (drawn for HALO in the same bold style)
  app: [
    { eo: true, d: "M9 2h6a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3m2.25 5v5.19l-1.72-1.72-1.06 1.06L12 15.06l3.53-3.53-1.06-1.06-1.72 1.72V7zm-.75 11.5v1.5h3v-1.5z" },
  ],
  // a cloud with an up arrow (drawn for HALO in the same bold style)
  backup: [
    { eo: true, d: "M7 20a5 5 0 0 1-.93-9.914A6.5 6.5 0 0 1 18.6 9.7 5.2 5.2 0 0 1 17.8 20zM11.25 17h1.5v-3.69l1.47 1.47 1.06-1.06L12 10.44l-3.28 3.28 1.06 1.06 1.47-1.47z" },
  ],
  look: [
    { eo: true, d: "M10.847 21.934C5.867 21.362 2 17.133 2 12 2 6.477 6.477 2 12 2s10 4.477 10 10c0 5.157-3.283 4.733-6.086 4.37-1.618-.209-3.075-.397-3.652.518-.395.626.032 1.406.555 1.929a1.673 1.673 0 0 1 0 2.366c-.523.523-1.235.836-1.97.751M11.085 7a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M6.5 13a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3m11 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3m-3-4.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3" },
  ],
};

/** HALO on his tile (his drawing's 366 box, fitted to the 24 grid), his eyes a little bolder so they read at 34 px. */
function Mascot({ tile }: { tile: string }) {
  return (
    <G transform="translate(12 12.4) scale(0.064) translate(-259 -255)">
      <Circle cx={250} cy={280} r={150} fill="#FFFFFF" />
      <Rect x={201} y={225} width={34} height={86} rx={17} fill={tile} />
      <Rect x={274} y={227} width={32} height={82} rx={16} fill={tile} />
      <Ellipse cx={321.3} cy={140.1} rx={70} ry={28} fill="none" stroke="#FFC29E" strokeWidth={24} transform="rotate(27 321.3 140.1)" />
    </G>
  );
}

export function SettingIcon({ kind, size = 34 }: { kind: SettingKind; size?: number }) {
  const { theme } = useTheme();
  const base = kind === "halo" ? (THEMES[theme] ?? THEMES.teal).light.primary : TILE[kind];   // the strong theme colour in every mode
  const top = mix(base, "#FFFFFF", 0.14);
  const g = size * 0.6, off = (size - g) / 2, k = g / 24;
  const id = `tile-${kind}`;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={top} />
          <Stop offset="1" stopColor={base} />
        </LinearGradient>
      </Defs>
      <Rect width={size} height={size} rx={size * 0.38} fill={`url(#${id})`} />
      {kind === "halo" ? (
        <G transform={`translate(${off} ${off}) scale(${k})`}><Mascot tile={base} /></G>
      ) : GLYPH[kind].map((p, i) => (
        <Path key={i} d={p.d} fill="#FFFFFF" fillRule={p.eo ? "evenodd" : "nonzero"} clipRule={p.eo ? "evenodd" : "nonzero"}
          transform={`translate(${off} ${off}) scale(${k})`} />
      ))}
    </Svg>
  );
}
