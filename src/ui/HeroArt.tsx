import { View } from "react-native";
import Svg, { Circle, Ellipse, G, Path } from "react-native-svg";
import { mix } from "./color";
import { useTheme } from "./ThemeProvider";

/*
  Decorative art behind HALO in the header (Today: top-right corner; You: a wider version).
  Faint and away from the text, so it never hurts readability. Hidden from screen readers.
  Same shapes as the prototype's HeroArt ("orbits" for the HALO character).
*/
const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`;

export function HeroArt({ wide = false, width }: { wide?: boolean; width?: number }) {
  const { c } = useTheme();
  const light = mix(c.mascot, "#FFFFFF", 0.3);
  const accent = c.accent;
  const accentLight = mix(c.accent, "#FFFFFF", 0.55);
  const w = wide ? (width ?? 360) : 220;
  const h = wide ? 230 : 170;
  const cx = w - 46, cy = wide ? 70 : 66;
  const rot = `rotate(-12 ${cx} ${cy})`;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", top: 0, right: 0 }}>
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <G fill="none" stroke={light} strokeOpacity={0.22} strokeWidth={1.5}>
        <Ellipse cx={cx} cy={cy} rx={62} ry={24} transform={rot} />
        <Ellipse cx={cx} cy={cy} rx={98} ry={38} transform={rot} strokeDasharray="3 7" />
        {wide && <Ellipse cx={cx} cy={cy} rx={168} ry={64} transform={rot} />}
        {wide && <Ellipse cx={cx} cy={cy} rx={250} ry={96} transform={rot} strokeDasharray="2 9" />}
      </G>
      <G fill={accent} fillOpacity={0.8}>
        <Circle cx={cx - 60} cy={cy + 14} r={3.4} />
        <Circle cx={cx + 30} cy={cy - 34} r={2.4} />
        {wide && <Circle cx={cx - 162} cy={cy + 38} r={4} />}
        {wide && <Circle cx={cx - 232} cy={cy + 70} r={2.6} />}
      </G>
      <G fill={accentLight} fillOpacity={0.75}>
        <Path d={star(cx - 96, 22, 5)} />
        <Path d={star(cx - 30, cy + 46, 3.5)} />
        {wide && <Path d={star(cx - 200, 30, 6)} />}
        {wide && <Path d={star(cx - 270, 120, 4)} />}
        {wide && <Path d={star(cx - 130, cy + 96, 3.5)} />}
      </G>
    </Svg>
    </View>
  );
}
