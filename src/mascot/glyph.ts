/*
  Each mascot's one-colour outline, for small places the phone draws itself: the focus pill in the status bar
  and the marker on the Live Update's bar. A new mascot adds one entry here: its outline, where the water starts
  and ends, three eye shapes and (if it has one) a halo. No mascot (HALO's voice off) is a plain drop.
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

const HEAD = "M22.5 31 C21.5 24.5 27.5 23 33.5 27.5 L44 34.5 C52 32.5 64 31.5 74.5 33 L86 24.5 C92.5 20 98.5 21.5 98 28.5 C99 40 100.5 52 99 63 C97.5 77 86 84.5 60 84.5 C34 84.5 22 76.5 21 62.5 C20 50.5 21.5 40.5 22.5 31 Z";
const oval = (x: number, y: number) => `M${x - 5.5} ${y} a5.5 7 0 1 0 11 0 a5.5 7 0 1 0 -11 0`;
const rest = (x: number, y: number) => `M${x - 7} ${y - 1} Q${x} ${y + 6} ${x + 7} ${y - 1}`;
const happy = (x: number, y: number) => `M${x - 7} ${y + 3} Q${x} ${y - 5} ${x + 7} ${y + 3}`;

/** HALO: the same head as the mascot drawing (src/mascot/Halo.tsx), with its halo above the ears. */
export const HALO_GLYPH: MascotGlyph = {
  box: [14, 0, 92, 92],
  outline: HEAD,
  water: [88, 18],
  eyes: { open: [oval(44, 56), oval(76, 56)], rest: [rest(44, 56), rest(76, 56)], happy: [happy(44, 56), happy(76, 56)] },
  eyeWidth: 6,
  halo: { cx: 60, cy: 11, rx: 22, ry: 6, rotate: -6, width: 6 },
};

/** No mascot: a drop that fills, with the same rules and no face. */
export const DROP_GLYPH: MascotGlyph = {
  box: [0, 0, 92, 92],
  outline: "M46 5 C46 5 15 41 15 59 C15 76 29 88 46 88 C63 88 77 76 77 59 C77 41 46 5 46 5 Z",
  water: [93, 4],
  eyes: { open: [], rest: [], happy: [] },
  eyeWidth: 0,
  halo: null,
};

/**
  The hooded figure (src/mascot/Hood.tsx), a third of its size. One path does it all: the phone fills by winding
  direction, so the face (drawn the other way round) is a hole, and the lip inside it (drawn the first way) is filled
  again. No eyes and no halo.
*/
export const HOOD_GLYPH: MascotGlyph = {
  box: [0, 0, 70, 96],
  outline:
    "M34.67 2 C40.67 6.67 48.67 14.67 51.67 26 C54 34.67 54.67 42.67 56.67 50 L66 63.33 L60.67 65.33 L67.33 78 L40.67 94 L34.67 91.33 L28.67 94 L2 78 L8.67 65.33 L3.33 63.33 L12.67 50 C14.67 42.67 15.33 34.67 17.67 26 C20.67 14.67 28.67 6.67 34.67 2 Z " +
    "M20.67 44 L20.67 50.67 L34.67 69.33 L48.67 50.67 L48.67 44 C48.67 33.33 42.67 26 34.67 23.33 C26.67 26 20.67 33.33 20.67 44 Z " +
    "M30 58.83 Q35.33 59.17 38.8 56.43 Q41 57 40.53 58.9 Q35.33 62.17 30 61.83 Q28.5 60.33 30 58.83 Z",
  water: [97, 1],
  eyes: { open: [], rest: [], happy: [] },
  eyeWidth: 0,
  halo: null,
};

/** The outline for the focus pill: the chosen mascot, or the plain drop when the user turned the mascot off. */
export const glyphFor = (voice: string, character: string = "halo"): MascotGlyph =>
  voice === "off" ? DROP_GLYPH : character === "hood" ? HOOD_GLYPH : HALO_GLYPH;
