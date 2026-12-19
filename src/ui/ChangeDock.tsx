import { ArrowRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as copy from "../copy";
import { fmtTime, relSession } from "../engine/time";
import { Halo } from "../mascot/Halo";
import { usePlan } from "../state/store";
import { barHeight } from "./barSize";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

/**
 * Changes HALO made by itself (3.1, 3.7), floating above the tab bar. Small changes: what moved, with Undo for each,
 * Undo all and Looks good. Bigger ones (past the Rescheduling setting): nothing moves until the user approves.
 */
export function ChangeDock() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const ch = usePlan((s) => s.change);
  const now = usePlan((s) => s.now);
  const face = usePlan((s) => s.voice !== "off");
  const [review, setReview] = useState(false);
  if (!ch) return null;
  const st = usePlan.getState();
  const n = ch.moves.length;
  const asking = !!ch.pending;
  const list = (undo: boolean) => (
    <ScrollView style={{ maxHeight: 230 }} contentContainerStyle={{ gap: 2 }}>
      {ch.moves.map((m) => (
        <View key={m.oldId} style={[s.item, { borderTopColor: c.line }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={[s.itemTitle, { color: c.ink }]}>{m.title}</Text>
            <View style={s.moveRow}>
              <Text style={[s.from, { color: c.ink3 }]}>{relSession(m.from, now)} {fmtTime(m.from)}</Text>
              <ArrowRight size={13} color={c.ink3} />
              {m.to != null
                ? <Text style={[s.to, { color: c.ink }]}>{relSession(m.to, now)} {fmtTime(m.to)}</Text>
                : <Text style={[s.to, { color: c.onAccentSoft }]}>{copy.change.noTime}</Text>}
            </View>
            <Text style={[s.why, { color: c.ink2 }]}>{m.why}</Text>
          </View>
          {undo && <Pressable accessibilityRole="button" accessibilityLabel={`${copy.change.undo} ${m.title}`} onPress={() => st.undoMove(m.oldId)} style={s.undo}><Text style={[s.undoTxt, { color: c.primaryPress }]}>{copy.change.undo}</Text></Pressable>}
        </View>
      ))}
    </ScrollView>
  );
  return (
    <View pointerEvents="box-none" style={[s.dock, { bottom: barHeight(insets.bottom) + 8 }]}>
      <View accessibilityLabel={asking ? copy.change.askLabel : copy.change.label} style={[s.card, { backgroundColor: c.surface, borderColor: c.line }, !c.flat && s.shadow]}>
        <View style={s.head}>
          {face && <Halo state="explaining" size={40} />}
          <View style={{ flex: 1 }}>
            <Text style={[s.title, { color: c.ink }]}>{asking ? copy.change.ask(ch.trigger, n) : copy.change.moved(n)}</Text>
            <Text style={[s.sub, { color: c.ink2 }]}>{asking ? copy.change.askSub : copy.change.because(ch.trigger)}</Text>
          </View>
        </View>
        {(!asking || review) && list(!asking)}
        <View style={s.foot}>
          <Pressable accessibilityRole="button" onPress={() => { setReview(false); asking ? st.keepOldPlan() : st.undoChange(); }} style={[s.btn, { borderColor: c.lineStrong, borderWidth: 1.5 }]}>
            <Text style={[s.btnTxt, { color: c.ink }]}>{asking ? copy.change.keepOld : copy.change.undoAll}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { if (asking && !review) setReview(true); else { setReview(false); asking ? st.approveChange() : st.dismissChange(); } }}
            style={({ pressed }) => [s.btn, { backgroundColor: asking && !review ? c.primarySoft : pressed ? c.primaryPress : c.primary }]}>
            <Text style={[s.btnTxt, { color: asking && !review ? c.onPrimarySoft : c.onPrimary }]}>{asking ? (review ? copy.change.apply : copy.change.review) : copy.change.ok}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  dock: { position: "absolute", left: 12, right: 12 },
  card: { padding: 14, gap: 12, borderRadius: radius.lg + 4, borderWidth: 1 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8, borderWidth: 0 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 15.5, lineHeight: 21, fontFamily: "PlusJakartaSans_800ExtraBold" },
  sub: { fontSize: 13, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  item: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, paddingBottom: 6, borderTopWidth: 1 },
  itemTitle: { fontSize: 14, fontFamily: "PlusJakartaSans_700Bold" },
  moveRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  from: { fontSize: 12.5, fontFamily: "PlusJakartaSans_600SemiBold", textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  to: { fontSize: 12.5, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  why: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium" },
  undo: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  undoTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  foot: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, minHeight: 44, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  btnTxt: { fontSize: 14, fontFamily: "PlusJakartaSans_800ExtraBold" },
});
