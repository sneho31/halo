import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

/** Where the stripes go: "/" lines that cover the whole w × h box. */
export function hatchPath(w: number, h: number, period: number): string {
  const step = period * Math.SQRT2;
  let d = "";
  for (let x = -h - step; x < w + step; x += step) d += `M${x.toFixed(1)} ${h} L${(x + h).toFixed(1)} 0 `;
  return d;
}

/**
 * Diagonal stripes filling the parent. Drawn as real lines: on Android a rotated SVG <Pattern>
 * stops before the right edge, so the stripes did not cover the card.
 */
export function Hatch({ color, period, stripe }: { color: string; period: number; stripe: number }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size.w > 0 && (
        <Svg width={size.w} height={size.h}>
          {/* longer than the box at both ends, so the line caps are never visible */}
          <Path d={hatchPath(size.w, size.h, period)} stroke={color} strokeWidth={stripe} strokeLinecap="square" fill="none" />
        </Svg>
      )}
    </View>
  );
}
