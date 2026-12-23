import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { fmtDur, fmtRange, WD_LONG, weekday, whole } from "../engine/time";
import { checkChange, checkInCards, planAs, type CheckCard } from "../state/checkin";
import { planInputOf, usePlan } from "../state/store";
import { feel } from "../ui/feel";
import { useTheme } from "../ui/ThemeProvider";
import { TimeScrubber } from "../ui/TimeScrubber";
import { CloseSheet } from "../ui/Header";
import { sheetTop } from "../ui/reach";
import { TallTitle } from "../ui/TallTitle";
import { Button } from "../ui/Button";
import { radius, TOUCH } from "../ui/theme";

/** The evening check-in (W7): one card per task, slide to how long you worked on it. Under a minute, no blame. */
export default function CheckIn() {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments, calBlocks: s.calBlocks })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const cards = useMemo(() => (input ? checkInCards(input, plan.now) : []), [input, plan.now]);
  const [worked, setWorked] = useState<Record<string, number>>(() => Object.fromEntries(cards.map((k) => [k.task.id, k.expected])));
  const above = sheetTop(useWindowDimensions().height, useSafeAreaInsets().top);
  const finish = () => { usePlan.getState().checkIn(worked); router.back(); };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={s.wrap}>
        {cards.length ? (
          <>
            <TallTitle above={above} halo="hello" title={copy.checkIn.title} sub={copy.checkIn.sheet} />
            {cards.map((k) => <Card key={k.task.id} k={k} value={worked[k.task.id] ?? k.expected} onChange={(v) => setWorked((w) => ({ ...w, [k.task.id]: v }))} />)}
          </>
        ) : (
          // empty (Blueprint 5.7): what this screen is for, and a way out
          <View style={s.empty}><TallTitle above={above} halo="happy" title={copy.checkIn.nothing} sub={copy.checkIn.nothingBody} /></View>
        )}
      </ScrollView>
      <CloseSheet />
      <View style={[s.foot, { borderTopColor: c.line, backgroundColor: c.bg }]}>
        <Button size="lg" kind={cards.length ? "fill" : "tonal"} onPress={finish}>{cards.length ? copy.checkIn.finish : copy.checkIn.close}</Button>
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
  const out = value >= 100 ? (k.later > 0 ? copy.checkIn.outFinished : copy.checkIn.outFinishedOnly) : diff > 0 ? (k.task.open ? copy.checkIn.outMoreOpen(fmtDur(diff)) : copy.checkIn.outMore(fmtDur(diff), due)) : diff < 0 ? copy.checkIn.outLess(fmtDur(-diff)) : copy.checkIn.outSame;
  // "As planned" only when it is its own step (a task planned all for today is simply "Finished")
  const chips: [string, number][] = [[copy.checkIn.noProgress, k.before], ...(k.expected > k.before && k.expected < 100 ? [[copy.checkIn.asPlanned, k.expected] as [string, number]] : []), [copy.checkIn.finished, 100]];
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }, !c.flat && s.shadow]}>
      <View style={s.top}>
        <Text numberOfLines={2} style={[s.cardTitle, { color: c.ink, flex: 1 }]}>{k.task.title}</Text>
        <Text style={[s.pct, { color: value >= 100 ? c.primaryPress : c.ink }]}>{value}%</Text>
      </View>
      <Text style={[s.cardMeta, { color: c.ink2 }]}>
        {k.of > k.sessions.length ? `${copy.checkIn.parts(k.from, k.to, k.of)} · ` : ""}{fmtRange(k.start, k.end)} · {whole(copy.checkIn.planned(fmtDur(k.planned)))}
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
  wrap: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 20, gap: 12 },
  empty: { flex: 1, justifyContent: "center", paddingBottom: 24 },
  card: { padding: 16, borderRadius: radius.lg + 4, borderWidth: 1 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1, borderWidth: 0 },
  cardTitle: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_800ExtraBold" },
  cardMeta: { marginTop: 3, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  dial: { marginTop: 8, marginHorizontal: -16 },
  top: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  pct: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  expected: { marginTop: 6, fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  chips: { flexDirection: "row", gap: 8, marginTop: 10 },
  chip: { flex: 1, minHeight: 40, borderRadius: 999, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  chipTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  out: { marginTop: 10, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  foot: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, borderTopWidth: 1 },
  skip: { minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
  skipTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
});
