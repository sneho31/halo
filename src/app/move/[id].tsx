import { router, useLocalSearchParams } from "expo-router";
import { ArrowRight, Pin, Sparkles } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { bestMove, moveSlots } from "../../engine/planner";
import { addDays, dayOf, fmtDur, fmtRange, fmtTime, MIN, relSession, relSessionLower, WD, WD_LONG, weekday, whole } from "../../engine/time";
import { planInputOf, usePlan } from "../../state/store";
import { feel } from "../../ui/feel";
import { SheetHeader } from "../../ui/Header";
import { Button } from "../../ui/Button";
import { useTheme } from "../../ui/ThemeProvider";
import { radius, TOUCH } from "../../ui/theme";

/** Move one session (task 3.8): HALO's best slot first, or any free time the user picks (pinned there). */
export default function MoveSheet() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments, calBlocks: s.calBlocks })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const best = useMemo(() => (input ? bestMove(input, id) : null), [input, id]);
  const days = useMemo(() => (input ? moveSlots(input, id) : []), [input, id]);
  const p = plan.profile;
  const [day, setDay] = useState<number | undefined>(() => (best && p ? dayOf(best.start, p) : days.find((d) => d.slots.some((sl) => !sl.over))?.day ?? days.find((d) => d.slots.length)?.day ?? days[0]?.day));
  const [pick, setPick] = useState<number | "best" | null>(best ? "best" : null);
  const x = plan.sessions.find((s) => s.id === id);
  const t = x && plan.tasks.find((k) => k.id === x.taskId);
  if (!x || !t || !p) return (
    <View style={[s.wrap, { flex: 1, backgroundColor: c.surface, gap: 16 }]}>
      <Text style={[s.sub, { color: c.ink }]}>{copy.empty.moveGone}</Text>
      <Button size="lg" onPress={() => router.back()}>{copy.empty.close}</Button>
    </View>
  );
  const now = plan.now;
  const len = (x.end - x.start) / MIN;
  const cur = days.find((d) => d.day === day);
  const selDay = typeof pick === "number" ? days.find((d) => d.slots.some((sl) => sl.start === pick)) : undefined;
  const sel = selDay?.slots.find((sl) => sl.start === pick);
  const when = (ms: number) => `${relSessionLower(ms, now)} ${fmtTime(ms)}`;
  const today = dayOf(now, p);
  const dayName = (d: number) => (d === today ? copy.move.today : d === addDays(today, 1) ? copy.move.tomorrow : WD[weekday(d)]);
  const go = () => {
    if (pick === "best") usePlan.getState().moveSession(id);
    else if (typeof pick === "number") usePlan.getState().moveSessionTo(id, pick);
    else return;
    router.back();
  };
  const label = pick === "best" && best ? copy.move.go(when(best.start)) : typeof pick === "number" ? copy.move.go(when(pick)) : copy.move.pick;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={s.wrap}>
        <SheetHeader title={copy.move.title} />
        <Text style={[s.sub, { color: c.ink2 }]}>{copy.move.sub(t.title, fmtDur(len), `${relSessionLower(x.start, now)}, ${whole(fmtRange(x.start, x.end))}`)}</Text>

        {best ? (
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: pick === "best" }} onPress={() => { feel("light"); setPick("best"); setDay(dayOf(best.start, p)); }}
            style={[s.best, { backgroundColor: pick === "best" ? c.primarySoft : c.surfaceSunk, borderColor: pick === "best" ? c.primary : "transparent" }]}>
            <View style={s.bestTag}><Sparkles size={14} color={c.primaryPress} /><Text style={[s.bestTagTxt, { color: c.primaryPress }]}>{copy.move.best}</Text></View>
            <Text style={[s.bestTime, { color: c.ink }]}>{relSession(best.start, now)}, {fmtRange(best.start, best.end)}</Text>
            {!!best.reason && <Text style={[s.small, { color: c.ink2 }]}>{best.reason}</Text>}
          </Pressable>
        ) : <View style={[s.risk, { backgroundColor: c.accentSoft }]}><Text style={[s.small, { color: c.onAccentSoft }]}>{copy.move.noBest}</Text></View>}

        <Text style={[s.section, { color: c.ink2 }]}>{copy.move.orPick}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.days} accessibilityRole="radiogroup" accessibilityLabel="Day">
          {days.map((d) => {
            const on = d.day === day;
            const full = d.rest || d.load >= d.cap;
            const fill = d.cap ? Math.min(1, d.load / d.cap) : 1;
            return (
              <Pressable key={d.day} accessibilityRole="radio" accessibilityState={{ checked: on }}
                accessibilityLabel={`${dayName(d.day)} ${new Date(d.day).getDate()}, ${d.rest ? "rest day" : `${fmtDur(d.load)} of ${fmtDur(d.cap)} planned`}`}
                onPress={() => { feel("light"); setDay(d.day); }}
                style={[s.day, { backgroundColor: on ? c.primary : c.surfaceSunk }]}>
                <Text style={[s.dayName, { color: on ? c.onPrimary : c.ink2 }]}>{dayName(d.day)}</Text>
                <Text style={[s.dayDate, { color: on ? c.onPrimary : c.ink }]}>{new Date(d.day).getDate()}</Text>
                <View style={[s.dayBar, { backgroundColor: on ? "rgba(255,255,255,0.3)" : c.line }]}>
                  <View style={{ width: `${fill * 100}%`, height: "100%", borderRadius: 3, backgroundColor: full ? (on ? c.onPrimary : c.ink3) : on ? c.onPrimary : c.primary }} />
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        {cur && (cur.slots.length ? (
          <View style={s.slots} accessibilityRole="radiogroup" accessibilityLabel="Start time">
            {cur.slots.map((sl) => {
              const on = pick === sl.start;
              return (
                <Pressable key={sl.start} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${fmtTime(sl.start)}${sl.over ? ", over your daily limit" : ""}`}
                  onPress={() => { feel("light"); setPick(sl.start); }}
                  style={[s.slot, { backgroundColor: on ? c.primary : c.surface, borderColor: on ? c.primary : sl.over ? c.ink3 : c.lineStrong, borderStyle: sl.over && !on ? "dashed" : "solid" }]}>
                  <Text style={[s.slotTxt, { color: on ? c.onPrimary : c.ink }]}>{fmtTime(sl.start)}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : <Text style={[s.small, { color: c.ink2, marginTop: 12 }]}>{cur.rest ? copy.move.restDay : copy.move.noneFits(fmtDur(len))}</Text>)}

        {sel?.over && selDay
          ? <Text style={[s.small, s.note, { color: c.ink }]}>{copy.move.over(WD_LONG[weekday(selDay.day)], fmtDur(selDay.load + len), fmtDur(selDay.cap))}</Text>
          : cur?.slots.some((sl) => sl.over) && <Text style={[s.caption, s.note, { color: c.ink3 }]}>{copy.move.legend}</Text>}
        {typeof pick === "number" && <View style={[s.pinRow, s.note]}><Pin size={13} color={c.ink3} /><Text style={[s.caption, { color: c.ink3 }]}>{copy.move.pinNote}</Text></View>}
      </ScrollView>
      <View style={[s.foot, { borderTopColor: c.line }]}>
        <Button size="lg" icon={ArrowRight} disabled={pick == null} onPress={go}>{label}</Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 20 },
  sub: { marginTop: 4, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium", marginBottom: 14, fontVariant: ["tabular-nums"] },
  best: { padding: 14, gap: 4, borderRadius: radius.lg, borderWidth: 1.5 },
  bestTag: { flexDirection: "row", alignItems: "center", gap: 6 },
  bestTagTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_800ExtraBold" },
  bestTime: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  risk: { padding: 14, borderRadius: radius.lg },
  section: { marginTop: 22, marginBottom: 10, fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  days: { gap: 6, paddingRight: 8 },
  day: { minWidth: 54, paddingHorizontal: 6, paddingVertical: 8, alignItems: "center", gap: 2, borderRadius: 16 },
  dayName: { fontSize: 12, fontFamily: "PlusJakartaSans_700Bold" },
  dayDate: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  dayBar: { width: 30, height: 4, marginTop: 4, borderRadius: 3, overflow: "hidden" },
  slots: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  slot: { width: "22.5%", minHeight: TOUCH, alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1.5 },
  slotTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  small: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium" },
  note: { marginTop: 12 },
  pinRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  foot: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, borderTopWidth: 1 },
});
