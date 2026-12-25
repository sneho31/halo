/*
  HALO's one-colour outline, for small places the phone draws itself: the focus pill in the status bar and the
  marker on the Live Update's bar. It says where the water starts and ends, his three eye shapes and his halo.
*/

export type GlyphEyes = "open" | "rest" | "happy";

export interface MascotGlyph {
  /** the drawing box: x, y, width, height */
  box: [number, number, number, number];
  /** SVG path data, in box units */
  outline: string;
  /** the water line when empty and when full, in box units (y grows downward) */
  water: [number, number];
  /** open eyes are filled shapes; resting and happy eyes are strokes */
  eyes: Record<GlyphEyes, string[]>;
  eyeWidth: number;
  halo: { cx: number; cy: number; rx: number; ry: number; rotate: number; width: number } | null;
}

/*
  HALO, round: his body, his pill eyes and his crooked halo, from the drawing in src/mascot/art.ts (its 366-unit box
  around him, scaled to 92). The eye strokes are a little bolder than in the drawing, so they still read at 24 dp.
*/
const S = 92 / 366;
const at = (x: number, y: number) => `${+((x - 76) * S).toFixed(1)} ${+((y - 72) * S).toFixed(1)}`;
const pill = (x: number, w: number, h: number) => {
  const r = (w / 2) * S, top = (268 - h / 2 + w / 2 - 72) * S, len = (h - w) * S;
  return `M${+((x - w / 2 - 76) * S).toFixed(1)} ${+top.toFixed(1)} a${+r.toFixed(2)} ${+r.toFixed(2)} 0 0 1 ${+(2 * r).toFixed(2)} 0 v${+len.toFixed(1)} a${+r.toFixed(2)} ${+r.toFixed(2)} 0 0 1 ${+(-2 * r).toFixed(2)} 0 Z`;
};
const R = 150 * S;

export const HALO_GLYPH: MascotGlyph = {
  box: [0, 0, 92, 92],
  outline: `M${at(100, 280)} a${+R.toFixed(2)} ${+R.toFixed(2)} 0 1 0 ${+(2 * R).toFixed(2)} 0 a${+R.toFixed(2)} ${+R.toFixed(2)} 0 1 0 ${+(-2 * R).toFixed(2)} 0 Z`,
  water: [93.5, 11],
  eyes: {
    open: [pill(218, 27, 82), pill(290, 23.5, 78)],
    rest: [`M${at(199, 265)} Q${at(217, 281)} ${at(235, 265)}`, `M${at(273, 265)} Q${at(290, 280)} ${at(307, 264)}`],
    happy: [`M${at(177, 279.5)} Q${at(206, 245.5)} ${at(235, 279.5)}`, `M${at(273.5, 279)} Q${at(300, 246.5)} ${at(326.5, 279)}`],
  },
  eyeWidth: 5,
  halo: { cx: +((321.3 - 76) * S).toFixed(1), cy: +((140.1 - 72) * S).toFixed(1), rx: +(70 * S).toFixed(1), ry: +(28 * S).toFixed(1), rotate: 27, width: +(20 * S).toFixed(1) },
};
