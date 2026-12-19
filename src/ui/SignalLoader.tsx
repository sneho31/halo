import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";

/*
  Five bars that rise and fall in turn: "something is thinking". After the "signal" inline loader from
  Generative Loaders (MIT, Kasturi Khanke and contributors), rebuilt for React Native: same 1.2 s cycle, bars from
  25 % to full height and from faint to solid, each 0.12 s behind the one before.
*/
const CYCLE = 1200;
const BARS = [0, 1, 2, 3, 4];

function Bar({ t, i, h, color, w }: { t: SharedValue<number>; i: number; h: number; color: string; w: number }) {
  const style = useAnimatedStyle(() => {
    const p = (((t.value - i * 0.1) % 1) + 1) % 1;              // this bar's place in the cycle (0.12 s of 1.2 s each)
    const up = p < 0.5 ? p * 2 : (1 - p) * 2;                    // 0 → 1 → 0
    const e = up < 0.5 ? 2 * up * up : 1 - (-2 * up + 2) ** 2 / 2; // ease-in-out
    return { height: h * (0.25 + 0.75 * e), opacity: 0.28 + 0.72 * e };
  });
  return <Animated.View style={[{ width: w, borderRadius: 99, backgroundColor: color }, style]} />;
}

export function SignalLoader({ size = 24, color }: { size?: number; color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: CYCLE, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1, false);
  }, [t]);
  const h = size * 0.76, w = Math.max(2, size * 0.12);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.box, { width: size, height: size }]}>
      <View style={[s.row, { height: h }]}>{BARS.map((i) => <Bar key={i} t={t} i={i} h={h} w={w} color={color} />)}</View>
    </View>
  );
}

const s = StyleSheet.create({
  box: { alignItems: "center", justifyContent: "center" },
  row: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
