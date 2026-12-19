import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";

/** Three dots that swell and brighten in turn: quiet "still working on it" beside a task's title. */
const CYCLE = 1200;

function Dot({ t, i, d, color }: { t: SharedValue<number>; i: number; d: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const p = (((t.value - i * 0.18) % 1) + 1) % 1;
    const up = p < 0.35 ? p / 0.35 : p < 0.7 ? 1 - (p - 0.35) / 0.35 : 0;   // a pulse, then rest
    const e = up * up * (3 - 2 * up);
    return { opacity: 0.3 + 0.7 * e, transform: [{ scale: 0.7 + 0.3 * e }] };
  });
  return <Animated.View style={[{ width: d, height: d, borderRadius: d / 2, backgroundColor: color }, style]} />;
}

export function DotPulse({ size = 18, color, label }: { size?: number; color: string; label?: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: CYCLE, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1, false);
  }, [t]);
  const d = Math.max(3, size * 0.24);
  return (
    <View accessible={!!label} accessibilityLabel={label} style={{ width: size, height: size, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      {[0, 1, 2].map((i) => <Dot key={i} t={t} i={i} d={d} color={color} />)}
    </View>
  );
}
