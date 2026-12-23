import { router, useLocalSearchParams } from "expo-router";
import { Check, RefreshCw } from "lucide-react-native";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { addDays, fmtDate, fmtDur, WD, WD_LONG, weekday } from "../engine/time";
import { Halo } from "../mascot/Halo";
import { accuracyWords, weekReview } from "../state/review";
import { usePlan } from "../state/store";
import { feel } from "../ui/feel";
import { Segmented } from "../ui/Segmented";
import { Button } from "../ui/Button";
import { TallPage } from "../ui/TallPage";
import { useTheme } from "../ui/ThemeProvider";
import { radius } from "../ui/theme";

/** The weekly review (W10, R8): running totals a slow day never resets. No missed counts, no streaks. */
export default function Review() {
  const { c } = useTheme();
  const { week } = useLocalSearchParams<{ week?: string }>();
  const [which, setWhich] = useState<"this" | "last">(week === "last" ? "last" : "this");
  const st = usePlan(useShallow((s) => ({ now: s.now, tasks: s.tasks, sessions: s.sessions })));
  const r = useMemo(() => weekReview(st.tasks, st.sessions, which === "last" ? addDays(st.now, -7) : st.now), [st, which]);
  const max = Math.max(1, ...r.days.map((d) => d.minutes));
  const card = [s.card, { backgroundColor: c.surface, borderColor: c.line }, c.flat ? { borderWidth: 1 } : s.shadow];
  const acc = r.accuracy ? accuracyWords(r.accuracy.ratio) : null;
  return (
    <TallPage title={copy.review.title} sub={`${fmtDate(r.from)} – ${fmtDate(addDays(r.from, 6))}`} gap={10}>
        <Segmented label={copy.review.which} value={which} onChange={setWhich} options={[{ id: "this", label: copy.review.thisWeek }, { id: "last", label: copy.review.lastWeek }]} />

        <View style={[card, s.hero, { backgroundColor: c.heroA }]}>
          <Halo state={r.focused > 0 ? "happy" : "quiet"} size={44} onHero />
          <View style={{ flex: 1 }}>
            <Text style={[s.heroLbl, { color: c.onHero2 }]}>{copy.review.focused}</Text>
            <Text style={[s.heroBig, { color: c.onHero }]}>{fmtDur(Math.round(r.focused))}</Text>
            <Text style={[s.heroSub, { color: c.onHero2 }]}>{copy.review.sessions(r.sessionsDone)}</Text>
          </View>
        </View>

        <Text style={[s.h, { color: c.ink2 }]}>{copy.review.finished}</Text>
        <View style={card}>
          {r.finished.length ? r.finished.map((t) => (
            <View key={t.id} style={s.done}><Check size={16} color={c.primary} strokeWidth={2.6} /><Text numberOfLines={1} style={[s.doneTxt, { color: c.ink }]}>{t.title}</Text></View>
          )) : <Text style={[s.body, { color: c.ink2 }]}>{copy.review.noneFinished}</Text>}
        </View>

        <Text style={[s.h, { color: c.ink2 }]}>{copy.review.busiest}</Text>
        <View style={card}>
          <View style={s.chart} accessible accessibilityLabel={r.days.map((d) => `${WD_LONG[weekday(d.day)]} ${fmtDur(Math.round(d.minutes))}`).join(", ")}>
            {r.days.map((d) => {
              const top = d.day === r.busiest;
              return (
                <View key={d.day} style={s.col}>
                  <View style={s.colBar}><View style={{ height: `${Math.max(3, (d.minutes / max) * 100)}%`, borderRadius: 6, backgroundColor: top ? c.primary : d.minutes ? c.chartPlan : c.surfaceSunk }} /></View>
                  <Text style={[s.colLbl, { color: top ? c.ink : c.ink3 }]}>{WD[weekday(d.day)].slice(0, 2)}</Text>
                </View>
              );
            })}
          </View>
          {r.busiest != null && <Text style={[s.body, { color: c.ink2 }]}>{copy.review.busiestDay(WD_LONG[weekday(r.busiest)], fmtDur(Math.round(r.days.find((d) => d.day === r.busiest)!.minutes)))}</Text>}
        </View>

        <Text style={[s.h, { color: c.ink2 }]}>{copy.review.estimates}</Text>
        <View style={card}>
          <Text style={[s.body, { color: c.ink }]}>{acc ? copy.review.acc[acc](Math.round(Math.abs(r.accuracy!.ratio - 1) * 100), r.accuracy!.tasks) : copy.review.accNone}</Text>
          {acc && acc !== "about" && <Text style={[s.small, { color: c.ink3 }]}>{copy.review.accHow}</Text>}
        </View>

        {which === "this" && (
          <>
            <Text style={[s.h, { color: c.ink2 }]}>{copy.review.next}</Text>
            <View style={card}>
              <Text style={[s.body, { color: c.ink }]}>{r.next.sessions ? copy.review.nextPlan(r.next.sessions, fmtDur(Math.round(r.next.minutes))) : copy.review.nextNone}</Text>
              {r.next.due.length > 0 && <Text style={[s.small, { color: c.ink2 }]}>{copy.review.due(r.next.due.slice(0, 3).map((t) => t.title).join(", "), r.next.due.length)}</Text>}
            </View>
          </>
        )}

        <Button size="lg" icon={RefreshCw} style={{ marginTop: 18 }} onPress={() => { feel("light"); usePlan.getState().freshStart(); router.back(); }}>{copy.review.fresh}</Button>
        <Text style={[s.small, { color: c.ink3, textAlign: "center" }]}>{copy.review.freshSub}</Text>
    </TallPage>
  );
}

const B = "PlusJakartaSans_700Bold", X = "PlusJakartaSans_800ExtraBold", M = "PlusJakartaSans_500Medium";
const s = StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: radius.lg + 4 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  hero: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 6, borderWidth: 0 },
  heroLbl: { fontSize: 13.5, fontFamily: B },
  heroBig: { fontSize: 34, lineHeight: 40, fontFamily: X, fontVariant: ["tabular-nums"] },
  heroSub: { fontSize: 13.5, fontFamily: M },
  h: { marginTop: 10, fontSize: 13.5, fontFamily: B, letterSpacing: 0.2 },
  done: { flexDirection: "row", alignItems: "center", gap: 10 },
  doneTxt: { flex: 1, fontSize: 15, fontFamily: B },
  body: { fontSize: 15, lineHeight: 22, fontFamily: M },
  small: { fontSize: 13.5, lineHeight: 19, fontFamily: M },
  chart: { flexDirection: "row", gap: 6, height: 110 },
  col: { flex: 1, alignItems: "center", gap: 6 },
  colBar: { flex: 1, width: "70%", justifyContent: "flex-end" },
  colLbl: { fontSize: 12, fontFamily: B },
});
