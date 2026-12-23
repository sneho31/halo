import { StyleSheet, View } from "react-native";
import { useTheme } from "./ThemeProvider";

/** Which step of a few this is: between the two buttons at the foot of the page. */
export function Steps({ at, of, label }: { /** from 1 */ at: number; of: number; label: string }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={label} style={s.steps}>
      {Array.from({ length: of }, (_, i) => i + 1).map((i) => <View key={i} style={[s.step, { backgroundColor: i <= at ? c.primary : c.lineStrong }, i === at && s.now, i < at && { opacity: 0.45 }]} />)}
    </View>
  );
}

const s = StyleSheet.create({
  steps: { flexDirection: "row", alignItems: "center", gap: 6 },
  step: { width: 7, height: 7, borderRadius: 4 },
  now: { width: 20 },
});
