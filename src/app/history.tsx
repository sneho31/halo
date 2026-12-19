import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft, ArrowRight } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as copy from "../copy";
import { getDb } from "../db/client";
import { listChangeSets } from "../db/repo";
import { addDays, fmtTime, planDay, relSession, WD_LONG, weekday } from "../engine/time";
import { usePlan } from "../state/store";
import { useTheme } from "../ui/ThemeProvider";
import { radius, space, TOUCH } from "../ui/theme";

/** Recent changes (3.2): every time HALO moved sessions by itself in the last 7 days, newest first, with why. */
export default function History() {
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const now = usePlan((s) => s.now);
  const sessions = usePlan((s) => s.sessions);   // re-read when the plan changes
  const sets = useMemo(() => listChangeSets(getDb()).filter((x) => x.applied && x.moves.length).reverse(), [sessions]);   // eslint-disable-line react-hooks/exhaustive-deps
  const dayName = (ms: number) => { const d = planDay(ms), t = planDay(now); return d === t ? copy.history.today : d === addDays(t, -1) ? copy.history.yesterday : WD_LONG[weekday(d)]; };
  let lastDay = "";
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={mode === "light" ? "dark" : "light"} />
      <View style={[s.bar, { paddingTop: insets.top }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={s.icon}><ArrowLeft size={22} color={c.ink} /></Pressable>
      </View>
      <ScrollView contentContainerStyle={[s.wrap, { paddingBottom: insets.bottom + 32 }]}>
        <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{copy.history.title}</Text>
        <Text style={[s.lead, { color: c.ink2 }]}>{copy.history.lead}</Text>
        {!sets.length && <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}><Text style={[s.body, { color: c.ink2 }]}>{copy.history.none}</Text></View>}
        {sets.map((cs) => {
          const d = dayName(cs.createdAt);
          const head = d !== lastDay ? d : null;
          lastDay = d;
          return (
            <View key={cs.id} style={{ gap: 8 }}>
              {head && <Text style={[s.day, { color: c.ink2 }]}>{head}</Text>}
              <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }, c.flat && { borderWidth: 1 }]}>
                <View style={s.setHead}>
                  <Text style={[s.trigger, { color: c.ink }]}>{cs.trigger}</Text>
                  <Text style={[s.when, { color: c.ink3 }]}>{fmtTime(cs.createdAt)}</Text>
                </View>
                {cs.moves.map((m) => (
                  <View key={m.oldId} style={[s.item, { borderTopColor: c.line }]}>
                    <Text numberOfLines={1} style={[s.itemTitle, { color: c.ink }]}>{m.title}</Text>
                    <View style={s.moveRow}>
                      <Text style={[s.from, { color: c.ink3 }]}>{relSession(m.from, now)} {fmtTime(m.from)}</Text>
                      <ArrowRight size={13} color={c.ink3} />
                      {m.to != null ? <Text style={[s.to, { color: c.ink }]}>{relSession(m.to, now)} {fmtTime(m.to)}</Text> : <Text style={[s.to, { color: c.onAccentSoft }]}>{copy.change.noTime}</Text>}
                    </View>
                    <Text style={[s.why, { color: c.ink2 }]}>{m.why}</Text>
                  </View>
                ))}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, minHeight: 56 },
  icon: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  wrap: { paddingHorizontal: space.screen, gap: 12 },
  title: { fontSize: 28, lineHeight: 34, fontFamily: "PlusJakartaSans_800ExtraBold" },
  lead: { fontSize: 14, lineHeight: 20, fontFamily: "PlusJakartaSans_500Medium", marginTop: -6 },
  day: { marginTop: 8, fontSize: 13, fontFamily: "PlusJakartaSans_700Bold" },
  card: { padding: 14, gap: 4, borderRadius: radius.lg + 4 },
  setHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8, paddingBottom: 6 },
  trigger: { flex: 1, fontSize: 15, fontFamily: "PlusJakartaSans_800ExtraBold" },
  when: { fontSize: 13, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  item: { gap: 2, paddingTop: 8, paddingBottom: 4, borderTopWidth: 1 },
  itemTitle: { fontSize: 14, fontFamily: "PlusJakartaSans_700Bold" },
  moveRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  from: { fontSize: 12.5, fontFamily: "PlusJakartaSans_600SemiBold", textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  to: { fontSize: 12.5, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  why: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium" },
  body: { fontSize: 14.5, lineHeight: 21, fontFamily: "PlusJakartaSans_500Medium" },
});
