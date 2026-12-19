import { router } from "expo-router";
import { X } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { Halo } from "../mascot/Halo";
import { fmtDur, fmtRange, WD_LONG, weekday } from "../engine/time";
import { checkChange, checkInCards, planAs, type CheckCard } from "../state/checkin";
import { planInputOf, usePlan } from "../state/store";
import { feel } from "../ui/feel";
import { useTheme } from "../ui/ThemeProvider";
import { TimeScrubber } from "../ui/TimeScrubber";
import { radius, TOUCH } from "../ui/theme";

/** The evening check-in (W7): one card per task, slide to how long you worked on it. Under a minute, no blame. */
export default function CheckIn() {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const cards = useMemo(() => (input ? checkInCards(input, plan.now) : []), [input, plan.now]);
  const [worked, setWorked] = useState<Record<string, number>>(() => Object.fromEntries(cards.map((k) => [k.task.id, k.expected])));
  const finish = () => { usePlan.getState().checkIn(worked); router.back(); };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={s.wrap}>
        <View style={s.head}>
          <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>{copy.checkIn.title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={s.close}><X size={22} color={c.ink2} /></Pressable>
        </View>
        {cards.length ? (
          <>
            <Text style={[s.lead, { color: c.ink2 }]}>{copy.checkIn.sheet}</Text>
            {cards.map((k) => <Card key={k.task.id} k={k} value={worked[k.task.id] ?? k.expected} onChange={(v) => setWorked((w) => ({ ...w, [k.task.id]: v }))} />)}
          </>
        ) : (
          // empty (Blueprint 5.7): what this screen is for, and a way out
          <View style={s.empty}>
            <Halo state="happy" size={72} />
            <Text style={[s.emptyTitle, { color: c.ink }]}>{copy.checkIn.nothing}</Text>
            <Text style={[s.emptyBody, { color: c.ink2 }]}>{copy.checkIn.nothingBody}</Text>
          </View>
        )}
      </ScrollView>
      <View style={[s.foot, { borderTopColor: c.line, backgroundColor: c.bg }]}>
        <Pressable accessibilityRole="button" onPress={finish} style={({ pressed }) => [s.cta, { backgroundColor: cards.length ? (pressed ? c.primaryPress : c.primary) : c.surfaceSunk }]}>
          <Text style={[s.ctaTxt, { color: cards.length ? c.onPrimary : c.ink }]}>{cards.length ? copy.checkIn.finish : copy.checkIn.close}</Text>
        </Pressable>
        {cards.length > 0 && (
          <Pressable accessibilityRole="button" onPress={() => { usePlan.getState().checkIn({}); router.back(); }} style={s.skip}>
            <Text style={[s.skipTxt, { color: c.primaryPress }]}>{copy.checkIn.skip}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Card({ k, value, onChange }: { k: CheckCard; value: number; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const diff = checkChange(k, value);
  const due = WD_LONG[weekday(k.task.deadline - 1)];
  const out = value >= 100 ? (k.later > 0 ? copy.checkIn.outFinished : copy.checkIn.outFinishedOnly) : diff > 0 ? copy.checkIn.outMore(fmtDur(diff), due) : diff < 0 ? copy.checkIn.outLess(fmtDur(-diff)) : copy.checkIn.outSame;
  // "As planned" only when it is its own step (a task planned all for today is simply "Finished")
  const chips: [string, number][] = [[copy.checkIn.noProgress, k.before], ...(k.expected > k.before && k.expected < 100 ? [[copy.checkIn.asPlanned, k.expected] as [string, number]] : []), [copy.checkIn.finished, 100]];
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }, !c.flat && s.shadow]}>
      <View style={s.top}>
        <Text numberOfLines={2} style={[s.cardTitle, { color: c.ink, flex: 1 }]}>{k.task.title}</Text>
        <Text style={[s.pct, { color: value >= 100 ? c.primaryPress : c.ink }]}>{value}%</Text>
      </View>
      <Text style={[s.cardMeta, { color: c.ink2 }]}>
        {k.of > k.sessions.length ? `${copy.checkIn.parts(k.from, k.to, k.of)} · ` : ""}{fmtRange(k.start, k.end)} · {copy.checkIn.planned(fmtDur(k.planned))}
      </Text>
      <View style={s.dial}>
        <TimeScrubber percent compact label={copy.checkIn.worked(k.task.title)} value={value} ground={c.surface} onChange={onChange} />
      </View>
      <Text style={[s.expected, { color: c.ink3 }]}>{copy.checkIn.expected(k.expected)}</Text>
      <View style={s.chips}>
        {chips.map(([label, v]) => {
          const on = value === v;
          return (
            <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { feel("light"); onChange(v); }}
              style={[s.chip, { backgroundColor: on ? c.primary : c.surface, borderColor: on ? c.primary : c.lineStrong }]}>
              <Text style={[s.chipTxt, { color: on ? c.onPrimary : c.ink }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text accessibilityLiveRegion="polite" style={[s.out, { color: diff > 0 ? c.ink : c.primaryPress }]}>{out}</Text>
      {planAs(value) !== value && <Text style={[s.expected, { color: c.ink3 }]}>{copy.checkIn.lastStretch(planAs(value))}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 20, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  title: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold" },
  close: { width: TOUCH, height: TOUCH, marginRight: -10, alignItems: "center", justifyContent: "center" },
  lead: { fontSize: 14, lineHeight: 20, fontFamily: "PlusJakartaSans_500Medium", paddingHorizontal: 4, marginTop: -4 },
  card: { padding: 16, borderRadius: radius.lg + 4, borderWidth: 1 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1, borderWidth: 0 },
  cardTitle: { fontSize: 17, lineHeight: 23, fontFamily: "PlusJakartaSans_800ExtraBold" },
  cardMeta: { marginTop: 3, fontSize: 13, lineHeight: 18, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  dial: { marginTop: 8, marginHorizontal: -16 },
  top: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  pct: { fontSize: 24, lineHeight: 28, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  expected: { marginTop: 6, fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_600SemiBold" },
  chips: { flexDirection: "row", gap: 8, marginTop: 10 },
  chip: { flex: 1, minHeight: 40, borderRadius: 999, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  chipTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  out: { marginTop: 10, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  foot: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1 },
  cta: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  ctaTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold" },
  skip: { minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: 6, paddingTop: 40, paddingHorizontal: 12 },
  emptyTitle: { fontSize: 17, lineHeight: 23, fontFamily: "PlusJakartaSans_700Bold", textAlign: "center", marginTop: 8 },
  emptyBody: { fontSize: 14.5, lineHeight: 21, fontFamily: "PlusJakartaSans_500Medium", textAlign: "center" },
  skipTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
});
