import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { barHeight } from "./barSize";
import { KeyboardScroll } from "./KeyboardScroll";
import { startLine } from "./reach";
import { useTheme } from "./ThemeProvider";
import { space, TOUCH, type } from "./theme";

const BAR = 56;

/**
 * A full page the way One UI does it: its name stands big in the middle of the part that is for looking, and what can be
 * touched starts under it, on the same line on every page. Scrolled up, all of that folds into the usual bar.
 * `folded`: a page whose tool needs the room starts that way. `tab`: one of the tabs, so nothing to go back to.
 */
export function TallPage({ title, sub, folded, tab, gap, children }: {
  title: string; /** what is said under the name */ sub?: ReactNode; folded?: boolean; tab?: boolean; gap?: number; children: ReactNode;
}) {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const low = insets.top + BAR, tall = Math.max(low, startLine(height)), fold = tall - low;
  const y = useSharedValue(folded ? fold : 0);
  const gone = [0, fold];
  const top = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(y.get(), gone, [0, -fold], Extrapolation.CLAMP) }] }));
  // the big name goes more slowly than the page and is gone when half of it is folded; the small one takes its place
  const big = useAnimatedStyle(() => ({
    opacity: interpolate(y.get(), [0, fold * 0.55], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(y.get(), gone, [0, fold * 0.4], Extrapolation.CLAMP) }],
  }));
  const small = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [fold * 0.6, fold], [0, 1], Extrapolation.CLAMP) }));
  const line = useAnimatedStyle(() => ({ opacity: interpolate(y.get(), [fold, fold + 8], [0, 1], Extrapolation.CLAMP) }));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      <KeyboardScroll offset={y} fold={fold} folded={folded}
        contentContainerStyle={{ minHeight: height + fold, paddingTop: tall, paddingHorizontal: space.screen, paddingBottom: tab ? barHeight(insets.bottom) + space[4] : insets.bottom + 32, gap }}>
        {children}
      </KeyboardScroll>
      <Animated.View pointerEvents="box-none" style={[s.top, { height: tall, backgroundColor: c.bg }, top]}>
        <Animated.View pointerEvents="none" style={[s.big, big]}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[s.name, { color: c.ink }]}>{title}</Text>
          {sub && <Text style={[s.sub, { color: c.ink2 }]}>{sub}</Text>}
        </Animated.View>
        <View pointerEvents="box-none" style={[s.bar, tab && { paddingHorizontal: space.screen }]}>
          {!tab && <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.back}><ArrowLeft size={22} color={c.ink} /></Pressable>}
          <Animated.Text aria-hidden numberOfLines={1} style={[s.small, { color: c.ink }, small]}>{title}</Animated.Text>
        </View>
        <Animated.View pointerEvents="none" style={[s.line, { backgroundColor: c.line }, line]} />
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0, right: 0 },
  big: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: space.screen },
  name: { textAlign: "center", ...type.display },
  sub: { textAlign: "center", ...type.body },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, height: BAR, flexDirection: "row", alignItems: "center", paddingHorizontal: 8 },
  back: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  small: { flex: 1, fontSize: 19, lineHeight: 26, fontFamily: "PlusJakartaSans_800ExtraBold" },
  line: { position: "absolute", left: 0, right: 0, bottom: 0, height: 1 },
});
