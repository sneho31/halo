import { Star } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { corrected, fitOptions, isActive } from "../engine/planner";
import { fmtDur, MIN, WD_LONG, weekday } from "../engine/time";
import type { FitOption } from "../engine/types";
import { Halo } from "../mascot/Halo";
import { planInputOf, usePlan } from "../state/store";
import { quote } from "../state/voice";
import { feel } from "./feel";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

/**
 * "This doesn't fit yet" (task 3.3, W3): what the task needs, what fits, and the ways to make it fit. Each option was
 * checked by re-planning (fitOptions), so whatever the user picks works. onChosen gets the option used.
 */
export function FitCard({ taskId, onChosen, whenFits }: { taskId: string; onChosen: (opt: FitOption, startedNow: boolean) => void; /** shown when there is nothing to fix */ whenFits?: React.ReactNode }) {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments })));
  const t = plan.tasks.find((x) => x.id === taskId);
  const { need, fits, options } = useMemo(() => {
    const input = planInputOf(plan);
    if (!t || !input) return { need: 0, fits: 0, options: [] as FitOption[] };
    const need = Math.max(0, corrected(t) - t.doneMin);
    const planned = plan.sessions.filter((x) => x.taskId === t.id && isActive(x)).reduce((a, x) => a + (x.end - x.start) / MIN, 0);
    const short = Math.max(0, need - planned);
    return { need, fits: planned, options: short > 0 ? fitOptions(input, t, short) : [] };
  }, [plan, t]);
  const [pick, setPick] = useState(0);
  if (!t || !options.length) return whenFits ? <>{whenFits}</> : null;
  const opt = options[Math.min(pick, options.length - 1)];
  const use = () => { feel("light"); onChosen(opt, usePlan.getState().chooseFit(t.id, opt)); };
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={s.lead}>
        <Halo state="explaining" size={36} />
        <Text style={[s.leadTxt, { color: c.ink }]}>{copy.fit.lead(quote(t.title), fmtDur(need), WD_LONG[weekday(t.deadline - 1)], fmtDur(fits), options.length)}</Text>
      </View>
      <View style={s.gap} accessible accessibilityLabel={`${copy.fit.needed} ${fmtDur(need)}, ${copy.fit.free} ${fmtDur(fits)}`}>
        {([[copy.fit.needed, need, c.accent], [copy.fit.free, fits, c.primary]] as const).map(([label, v, color]) => (
          <View key={label} style={s.gapRow}>
            <Text style={[s.gapLbl, { color: c.ink2 }]}>{label}</Text>
            <View style={[s.track, { backgroundColor: c.surfaceSunk }]}><View style={{ width: `${need ? Math.max(2, (v / need) * 100) : 0}%`, height: "100%", borderRadius: 4, backgroundColor: color }} /></View>
            <Text style={[s.gapVal, { color: c.ink }]}>{fmtDur(v)}</Text>
          </View>
        ))}
        <Text style={[s.small, { color: c.ink2 }]}>{copy.fit.short(fmtDur(need - fits))}</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.fit.ways} style={{ gap: 8 }}>
        {options.map((o, i) => {
          const on = o === opt;
          return (
            <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { feel("light"); setPick(i); }}
              style={[s.option, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primarySoft : c.surface }]}>
              <View style={[s.radio, { borderColor: on ? c.primary : c.lineStrong }]}>{on && <View style={[s.dot, { backgroundColor: c.primary }]} />}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={s.optHead}>
                  <Text style={[s.optTitle, { color: c.ink }]}>{o.title}</Text>
                  {o.recommended && <View style={[s.tag, { backgroundColor: c.accentSoft }]}><Star size={11} color={c.onAccentSoft} fill={c.onAccentSoft} /><Text style={[s.tagTxt, { color: c.onAccentSoft }]}>{copy.fit.recommended}</Text></View>}
                </View>
                <Text style={[s.small, { color: c.ink2 }]}>{o.cost}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="button" onPress={use} style={({ pressed }) => [s.cta, { backgroundColor: pressed ? c.primaryPress : c.primary }]}>
        <Text style={[s.ctaTxt, { color: c.onPrimary }]}>{copy.fit.use}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 14, padding: 16, borderRadius: radius.lg + 4, borderWidth: 1 },
  lead: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  leadTxt: { flex: 1, fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_600SemiBold" },
  gap: { gap: 8 },
  gapRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  gapLbl: { minWidth: 54, flexShrink: 0, fontSize: 13, fontFamily: "PlusJakartaSans_600SemiBold" },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden" },
  gapVal: { minWidth: 56, flexShrink: 0, textAlign: "right", fontSize: 13, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  small: { fontSize: 13, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium" },
  option: { flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 12, borderRadius: radius.md + 2, borderWidth: 1.5, minHeight: TOUCH },
  radio: { width: 20, height: 20, marginTop: 1, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  optHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  optTitle: { fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99 },
  tagTxt: { fontSize: 11.5, fontFamily: "PlusJakartaSans_700Bold" },
  cta: { minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  ctaTxt: { fontSize: 16, fontFamily: "PlusJakartaSans_800ExtraBold" },
});
