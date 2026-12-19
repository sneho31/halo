import Svg, { Ellipse, Path } from "react-native-svg";
import { usePlan } from "../state/store";
import { mix } from "../ui/color";
import { useTheme } from "../ui/ThemeProvider";
import { Hood } from "./Hood";
import type { Character, HaloState } from "./types";


const INK = "#0E2A2E";
const WHITE = "#FFFFFF";

/**
 * HALO: a little cat drawn like a quick marker doodle (direction H): soft wobbly shapes, no outline,
 * a bell body, a curly tail and an apricot halo above the ears. Feelings show in tiny chunky features:
 * dash eyes when happy or quiet, and a small "w" mouth.
 *
 * Colour: white on the teal header and in the dark modes; mint on light surfaces (white would vanish there).
 * A colour the user picks (prefs.mascot) overrides both.
 *
 * When the user picked the hooded figure (prefs.character), it is drawn instead, everywhere HALO appears;
 * `kind` draws a given one (the picker shows both).
 */
export function Halo({ state = "hello", size = 96, onHero, label, kind }: { state?: HaloState; size?: number; onHero?: boolean; label?: string; kind?: Character }) {
  const { c, mode } = useTheme();
  const chosen = usePlan((s) => s.prefs.mascot);
  const character = usePlan((s) => s.prefs.character);
  const onDark = onHero || mode !== "light";
  if ((kind ?? character) === "hood") return <Hood size={size} onLight={!onDark} label={label ?? `HALO, ${state}`} />;
  const body = chosen ?? (onDark ? WHITE : c.mascot);
  const isWhite = body.toUpperCase() === WHITE;
  const inner = isWhite ? "#E4EAEA" : mix(body, WHITE, 0.35);
  const blush = isWhite ? "#F6D9CD" : mix(c.accent, WHITE, 0.3);

  // the face, in the drawing's 120 × 120 box
  const expr = state === "explaining" ? "hello" : state === "quiet" ? "sleepy" : state;
  const shift = expr === "thinking" ? [2.5, -2.5] : expr === "listening" ? [0, -2] : [0, 0];
  const closed = expr === "happy" || expr === "sleepy";
  const eye = (x0: number, y0: number) => {
    const x = x0 + shift[0], y = y0 + shift[1];
    if (expr === "happy") return `M${x - 6.5} ${y + 1.5} Q${x} ${y - 2} ${x + 6.5} ${y + 1.5}`;
    if (expr === "sleepy") return `M${x - 6.5} ${y} Q${x} ${y + 1.8} ${x + 6.5} ${y}`;
    return `M${x - 3.4} ${y} a3.4 4.6 0 1 0 6.8 0 a3.4 4.6 0 1 0 -6.8 0`;
  };
  const mx = 60, my = 66;
  const w = `M${mx - 6} ${my} q3 4.2 6 0 q3 4.2 6 0`;
  const mouth = expr === "thinking" ? `M${mx - 2} ${my + 1.5} L${mx + 4} ${my + 0.5}`
    : expr === "listening" ? `M${mx - 2.6} ${my + 1.5} a2.6 3 0 1 0 5.2 0 a2.6 3 0 1 0 -5.2 0`
    : expr === "sleepy" ? `M${mx - 4} ${my} q2 2.8 4 0 q2 2.8 4 0`
    : w;
  const eyeProps = closed
    ? { fill: "none", stroke: INK, strokeWidth: 5, strokeLinecap: "round" as const }
    : { fill: INK };

  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessibilityRole="image" accessibilityLabel={label ?? `HALO, ${state}`}>
      <Path d="M83 104 C99 104 104 89 97 80 C92 74 85 76 87 82" fill="none" stroke={body} strokeWidth={7} strokeLinecap="round" />
      <Path d="M46 76 C41 90 37 103 35 111 C47 114.5 73 114.5 85.5 111.5 C83.5 103 79 89 74.5 76 Z" fill={body} />
      <Path
        d="M22.5 31 C21.5 24.5 27.5 23 33.5 27.5 L44 34.5 C52 32.5 64 31.5 74.5 33 L86 24.5 C92.5 20 98.5 21.5 98 28.5 C99 40 100.5 52 99 63 C97.5 77 86 84.5 60 84.5 C34 84.5 22 76.5 21 62.5 C20 50.5 21.5 40.5 22.5 31 Z"
        fill={body}
      />
      <Path d="M28 32.5 L38.5 37.5 L30.5 46 Z" fill={inner} />
      <Path d="M92.5 29 L82 36.5 L91 44.5 Z" fill={inner} />
      <Ellipse cx={61} cy={14} rx={18} ry={5} fill="none" stroke={c.accent} strokeWidth={4} transform="rotate(-6 61 14)" />
      <Ellipse cx={33} cy={65} rx={6.5} ry={3.6} fill={blush} />
      <Ellipse cx={87} cy={65} rx={6.5} ry={3.6} fill={blush} />
      <Path d={eye(44, 56)} {...eyeProps} />
      <Path d={eye(76, 56)} {...eyeProps} />
      <Path d={mouth} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
