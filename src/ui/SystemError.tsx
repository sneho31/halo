import { Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePlan } from "../state/store";
import { isTheme, paletteFor, type Mode, type ThemeKey } from "./theme";

/**
 * A plain error screen (Blueprint 5.7, UX principle M4): the system voice, no mascot, what happened, that the
 * user's data is safe, and the next step. It doesn't depend on the app's state or theme provider, so it still
 * works when those are what failed.
 */
export function SystemError({ title, body, action, onAction, second, onSecond }: {
  title: string; body: string; action: string; onAction: () => void; second?: string; onSecond?: () => void;
}) {
  const system = useColorScheme();
  const c = paletteFor(savedTheme(), savedMode() ?? (system === "dark" ? "dark" : "light"));
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="alert" style={[s.wrap, { backgroundColor: c.bg, paddingTop: insets.top + 48, paddingBottom: insets.bottom + 24 }]}>
      <View style={{ flex: 1, gap: 10 }}>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{title}</Text>
        <Text style={[s.body, { color: c.ink2 }]}>{body}</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={onAction} style={({ pressed }) => [s.btn, { backgroundColor: pressed ? c.primaryPress : c.primary }]}>
        <Text style={[s.btnTxt, { color: c.onPrimary }]}>{action}</Text>
      </Pressable>
      {second && onSecond && (
        <Pressable accessibilityRole="button" onPress={onSecond} style={s.link}>
          <Text style={[s.linkTxt, { color: c.primaryPress }]}>{second}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** The user's own theme (Pitch black stays black), read without hooks so a broken store can't break this screen too. */
function savedMode(): Mode | null {
  try { return usePlan.getState().prefs.mode || null; } catch { return null; }
}

function savedTheme(): ThemeKey {
  try { const t = usePlan.getState().prefs.theme; return isTheme(t) ? t : "teal"; } catch { return "teal"; }
}

const s = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 24, gap: 8 },
  title: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold" },
  body: { fontSize: 16, lineHeight: 24, fontFamily: "PlusJakartaSans_500Medium" },
  btn: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  btnTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold" },
  link: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  linkTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
});
