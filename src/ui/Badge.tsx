import { CircleAlert, CircleCheck, Lock } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "./ThemeProvider";

export type Status = "ontrack" | "risk" | "full";

/** A status always has an icon and a word, never colour alone (and never red or green). */
export function Badge({ status, label, onHero, plain }: { status: Status; label?: string; onHero?: boolean; plain?: boolean }) {
  const { c } = useTheme();
  const text = label ?? (status === "ontrack" ? "On track" : status === "risk" ? "At risk" : "Full");
  const Icon = status === "ontrack" ? CircleCheck : status === "risk" ? CircleAlert : Lock;
  const bg = plain ? "transparent" : onHero ? (status === "risk" ? c.riskHero : "rgba(255,255,255,0.14)")
    : status === "risk" ? c.accentSoft : status === "full" ? c.neutralSoft : c.okSoft;
  const fg = onHero ? (status === "risk" ? c.onRiskHero : "#FFFFFF")
    : status === "risk" ? c.onAccentSoft : status === "full" ? c.ink2 : c.onOkSoft;
  return (
    <View style={[s.badge, { backgroundColor: bg }, plain && s.plain]}>
      <Icon size={plain ? 15 : 14} color={fg} strokeWidth={2.2} />
      <Text style={[s.txt, { color: fg }, plain && s.plainTxt]}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 24, paddingVertical: 2, paddingLeft: 8, paddingRight: 10, borderRadius: 999, alignSelf: "flex-start" },
  txt: { fontSize: 12.5, fontFamily: "PlusJakartaSans_700Bold" },
  plain: { paddingLeft: 0, paddingRight: 0, height: undefined },
  plainTxt: { fontSize: 12.5, fontFamily: "PlusJakartaSans_600SemiBold" },
});
