import Svg, { Path } from "react-native-svg";

const BONE = "#F4F1EA";
const FACE = "#121010";
const COLLAR = "#C8161F";
/** a warm edge for light surfaces, so the bone-white hood doesn't vanish on white */
const EDGE = "#B9AE9C";

// the drawing, in a 320 × 320 box (it fills 196 × 276 of it)
const HOOD = "M160 26 C178 40 202 64 211 98 C218 124 220 148 226 170 L254 210 L238 216 L258 254 L178 302 L160 294 L142 302 L62 254 L82 216 L66 210 L94 170 C100 148 102 124 109 98 C118 64 142 40 160 26 Z";
/** the left half, a touch darker, as in a flat emblem lit from the right */
const SHADE = "M160 26 C142 40 118 64 109 98 C102 124 100 148 94 170 L66 210 L82 216 L62 254 L104 280 L104 190 L118 172 L118 152 C118 120 136 98 160 90 Z";
const FACE_D = "M118 152 C118 120 136 98 160 90 C184 98 202 120 202 152 L202 172 L160 228 L118 172 Z";
const COLLAR_D = "M118 172 L160 228 L202 172 L216 190 L160 274 L104 190 Z";
/** one line for the lips, a half smile: the same in every state */
const LIP = "M146 201 Q162 202 175 193";

/**
 * The hooded figure, HALO's second look (chosen in You → Look and feel): a flat emblem in bone white with a black
 * face, no eyes, one line for the lips and a red V collar. It keeps its own colours whatever the theme. The lip
 * and the edge grow a little in small sizes, so they still read at 22 dp.
 */
export function Hood({ size, onLight, label }: { size: number; onLight: boolean; label: string }) {
  const k = 296 / size; // drawing units per dp
  const lip = Math.max(3.2, 1.1 * k);
  const edge = Math.max(2, 0.9 * k);
  return (
    <Svg width={size} height={size} viewBox="12 16 296 296" accessibilityRole="image" accessibilityLabel={label}>
      <Path d={HOOD} fill={BONE} stroke={onLight ? EDGE : "none"} strokeWidth={onLight ? edge : 0} strokeLinejoin="round" />
      <Path d={SHADE} fill="#000000" fillOpacity={0.06} />
      <Path d={FACE_D} fill={FACE} />
      <Path d={COLLAR_D} fill={COLLAR} />
      <Path d={LIP} fill="none" stroke={BONE} strokeWidth={lip} strokeLinecap="round" />
    </Svg>
  );
}
