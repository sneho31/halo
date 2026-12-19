import { View } from "react-native";
import Animated, { useAnimatedProps, type SharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * How loud the last moments were, newest on the right, like a voice memo: tall while you speak, dots when it is quiet.
 * It only moves when sound really arrives, so it shows honestly whether the microphone hears you.
 */
export function VoiceWave({ levels, color, width, height = 24, bar = 3, gap = 3 }: { levels: SharedValue<number[]>; color: string; width: number; height?: number; bar?: number; gap?: number }) {
  const n = Math.floor((width + gap) / (bar + gap));
  const props = useAnimatedProps(() => {
    const l = levels.value;
    let d = "";
    for (let i = 0; i < n; i++) {
      const v = l[l.length - n + i] ?? 0;
      const h = Math.max(0.01, v * (height - bar));
      const x = i * (bar + gap) + bar / 2;
      d += `M${x.toFixed(1)} ${(height / 2 - h / 2).toFixed(1)}v${h.toFixed(1)}`;
    }
    return { d };
  });
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <AnimatedPath animatedProps={props} stroke={color} strokeWidth={bar} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}
