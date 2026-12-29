/* The frame every step of the first run stands in, and its big button. */
import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../ui/Button";
import { KeyboardScroll } from "../ui/KeyboardScroll";
import { space } from "../ui/theme";

export const GAP = 14;

export function Big({ children, onPress, ghost, disabled }: { children: string; onPress: () => void; ghost?: boolean; disabled?: boolean }) {
  return <Button size="lg" kind={ghost ? "ghost" : "fill"} disabled={disabled} onPress={onPress}>{children}</Button>;
}

export function Frame({ children, foot, footStyle }: { children: ReactNode; foot?: ReactNode; footStyle?: AnimatedStyle<ViewStyle> }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <KeyboardScroll contentContainerStyle={[s.frame, { paddingTop: insets.top }]}>{children}</KeyboardScroll>
      {foot && <Animated.View style={[s.foot, { paddingBottom: insets.bottom + 16 }, footStyle]}>{foot}</Animated.View>}
    </View>
  );
}

const s = StyleSheet.create({
  frame: { flexGrow: 1, paddingHorizontal: space.screen, paddingBottom: 24, gap: GAP }, foot: { paddingHorizontal: space.screen, paddingTop: 10, gap: 6 },
});
