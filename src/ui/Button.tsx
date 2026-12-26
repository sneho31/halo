import type { ComponentType } from "react";
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "./ThemeProvider";
import { TOUCH } from "./theme";

type IconT = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * The one button of the app. Large (52) for a screen's main action, regular (48) for everything else.
 * Filled, tonal, outlined, or ghost (text only). Disabled buttons stay in place, greyed, and say so to screen readers.
 * `waiting`: greyed too, but it can be pressed, and then says what is still missing.
 */
export function Button({ children, onPress, kind = "fill", size = "md", icon: Icon, grow, disabled, waiting, style }: {
  children: string; onPress: () => void; kind?: "fill" | "tonal" | "outline" | "ghost"; size?: "lg" | "md";
  icon?: IconT; grow?: boolean; disabled?: boolean; waiting?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  const fg = disabled ? c.ink3 : waiting ? c.ink2 : kind === "fill" ? c.onPrimary : kind === "tonal" ? c.onPrimarySoft : kind === "ghost" ? c.primaryPress : c.ink;
  const bg = (pressed: boolean) => disabled || waiting ? (kind === "ghost" ? "transparent" : c.surfaceSunk)
    : kind === "fill" ? (pressed ? c.primaryPress : c.primary) : kind === "tonal" ? c.primarySoft : "transparent";
  const lg = size === "lg";
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.btn, lg ? s.lg : s.md, { backgroundColor: bg(pressed), borderColor: kind === "outline" && !disabled ? c.lineStrong : "transparent" },
        pressed && (kind !== "fill" || waiting) && { opacity: 0.8 }, grow && { flex: 1 }, style]}>
      {Icon && <Icon size={18} color={fg} strokeWidth={2.2} />}
      <Text style={[lg ? s.lgTxt : s.mdTxt, { color: fg }]}>{children}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 999, borderWidth: 1.5 },
  lg: { minHeight: 52, paddingHorizontal: 20 },
  md: { minHeight: TOUCH, paddingHorizontal: 16 },
  lgTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  mdTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
});
