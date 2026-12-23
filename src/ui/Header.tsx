import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft, X } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type TextStyle } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "./ThemeProvider";
import { TOUCH, type } from "./theme";

/** The top of every sheet: its title and a close button, the same on each one. `titleStyle`: where the title comes and goes. */
export function SheetHeader({ title, titleStyle, onClose = () => router.back(), right }: { title: string; titleStyle?: AnimatedStyle<TextStyle>; onClose?: () => void; right?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={s.sheet}>
      <Animated.Text accessibilityRole="header" style={[s.sheetTitle, { color: c.ink }, titleStyle]}>{title}</Animated.Text>
      {right}
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={s.close}><X size={22} color={c.ink2} /></Pressable>
    </View>
  );
}

/** The same button on a sheet whose title stands lower, big and in the middle (TallTitle). */
export function CloseSheet({ onClose = () => router.back() }: { onClose?: () => void }) {
  const { c } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={[s.close, s.alone]}><X size={22} color={c.ink2} /></Pressable>;
}

/** The bar at the top of a page whose tool needs the room under it: back, and the page's name. Where a big title stands under it, the name shows once that is `scrolled` away. */
export function PageBar({ title, scrolled, right, onBack = () => router.back() }: { title?: string; scrolled?: boolean; right?: ReactNode; onBack?: () => void }) {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingTop: insets.top, backgroundColor: c.bg, borderBottomColor: scrolled ? c.line : "transparent" }]}>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={s.back}><ArrowLeft size={22} color={c.ink} /></Pressable>
      {title != null && <Text accessibilityRole={scrolled == null ? "header" : undefined} numberOfLines={1} style={[s.barTitle, scrolled == null && s.barName, { color: c.ink, opacity: scrolled === false ? 0 : 1 }]}>{title}</Text>}
      {right}
    </View>
  );
}

const s = StyleSheet.create({
  sheet: { flexDirection: "row", alignItems: "center", gap: 8 },
  sheetTitle: { flex: 1, ...type.title },
  close: { width: TOUCH, height: TOUCH, marginRight: -10, alignItems: "center", justifyContent: "center" },
  alone: { position: "absolute", top: 14, right: 20 },
  bar: { flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 8, borderBottomWidth: 1 },
  back: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  barTitle: { flex: 1, fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_800ExtraBold" },
  barName: { fontSize: 19, lineHeight: 26 },
});
