import { StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, type AnimatedStyle, type SharedValue } from "react-native-reanimated";
import { Halo } from "../../mascot/Halo";
import type { HaloState } from "../../mascot/types";
import { useTheme } from "../ThemeProvider";
import { space } from "../theme";

/** How big he is, and the height of his row: the longest question has two lines. So nothing below moves when it changes. */
const HIM = 54;
export const ASKS = 48;

/**
 * HALO stands on the edge of the Add field and asks one thing at a time; the question changes with what is typed. He
 * stands in the `middle` of it while his question is big above him, and steps aside for it when the keyboard opens.
 */
export function HaloAsks({ text, mood, middle, beside }: { text: string; mood: HaloState; /** 1 in the middle, 0 at the side */ middle: SharedValue<number>; /** the question's own coming and going */ beside: AnimatedStyle<ViewStyle> }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const across = (width - space.screen * 2 - HIM) / 2;
  const him = useAnimatedStyle(() => ({ transform: [{ translateX: middle.get() * across }] }));
  return (
    <View accessible accessibilityLabel={text} accessibilityLiveRegion="polite" style={[s.row, s.room]}>
      <Animated.View style={[s.him, him]}><Halo state={mood} size={HIM} says={text} /></Animated.View>
      <Animated.View style={[s.text, beside]}>
        <Animated.Text key={text} entering={FadeIn.duration(160)} style={[s.txt, { color: c.ink }]}>{text}</Animated.Text>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { minHeight: ASKS, justifyContent: "center" },
  room: { paddingLeft: HIM + 10 },
  him: { position: "absolute", left: 0, bottom: -1 },
  text: { paddingBottom: 4 },
  txt: { fontSize: 16, lineHeight: 21, fontFamily: "PlusJakartaSans_700Bold" },
});
