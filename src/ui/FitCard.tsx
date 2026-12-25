import { ArrowRight, ChevronDown, ChevronUp, Star } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { Button } from "./Button";
import { corrected, fitOptions, isActive } from "../engine/planner";
import { fmtDur, fmtTime, MIN, minutesOfDay, relDayLower, relSession, whole } from "../engine/time";
import type { FitOption, Move, Task } from "../engine/types";
import { Halo } from "../mascot/Halo";
import { planInputOf, usePlan } from "../state/store";
import { quote } from "../state/voice";
import { feel } from "./feel";
import { snap } from "./motion";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

/** When a task is due, for "needs 2 h by …": "tonight", "tomorrow", "tomorrow 9:00", "Thu 17 Dec 14:00". */
function dueWhen(deadline: number, now: number): string {
  const m = minutesOfDay(deadline);
  const endOfDay = m === 0 || m >= 23 * 60 + 59;
  const day = relDayLower(endOfDay ? deadline - 1 : deadline, now);
  if (!endOfDay) return `${day} ${fmtTime(deadline)}`;
  return day === "today" ? "tonight" : day;
}

/** Lengths and dates stay on one line: "4 h 45 m", "Tue 29 Dec". */
const together = (t: string) => t.replace(/\d+ h \d+ m\b|\d+ [hm]\b|\b[A-Z][a-z]{2} \d+ [A-Z][a-z]{2}\b/g, (x) => whole(x));

/**
 * What fits when only the margin is too long, as one bar: the user's own hours, the margin the chosen way keeps
 * (the full one stays as an outline), and a line where the free time ends.
 */
function MarginBar({ own, full, margin, room }: { own: number; full: number; margin: number; room: number }) {
  const { c } = useTheme();
  const keep = margin / full, end = room / full;
  const kept = useSharedValue(keep), line = useSharedValue(end);
  useEffect(() => { kept.set(snap(keep)); line.set(snap(end)); }, [keep, end, kept, line]);
  const keptStyle = useAnimatedStyle(() => ({ width: `${Math.max(0, kept.get()) * 100}%` }));
  const lineStyle = useAnimatedStyle(() => ({ left: `${Math.min(1, line.get()) * 100}%` }));
  const from = `${(own / full) * 100}%` as const;
  return (
    <View accessible accessibilityLabel={[copy.fit.yours(fmtDur(own)), copy.fit.margin(margin ? fmtDur(margin) : null), copy.fit.room(fmtDur(room))].join(", ")} style={{ gap: 14 }}>
      <View style={s.bar}>
        <View style={[s.part, { left: from, right: 0, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.lineStrong, opacity: 0.65 }]} />
        <Animated.View style={[s.part, { left: from, borderColor: c.primary, borderStyle: "dashed", borderWidth: margin ? 1.5 : 0, backgroundColor: c.primarySoft }, keptStyle]} />
        <View style={[s.part, s.own, { left: 0, width: from, backgroundColor: c.primary }]}><Text numberOfLines={1} style={[s.ownTxt, { color: c.onPrimary }]}>{copy.fit.yours(fmtDur(own))}</Text></View>
        <Animated.View style={[s.limit, { backgroundColor: c.accentStrong }, lineStyle]} />
      </View>
      <View style={s.barText}>
        <Text style={[s.gapLbl, { color: c.ink2 }]}>{copy.fit.margin(margin ? fmtDur(margin) : null)}</Text>
        <Text style={[s.gapLbl, { color: c.onAccentSoft }]}>{copy.fit.room(fmtDur(room))}</Text>
      </View>
    </View>
  );
}

/** What gives way, folded until asked for: each task, when it is due, and every session's old and new time. */
function Moves({ moves, tasks, now }: { moves: Move[]; tasks: Task[]; now: number }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronUp : ChevronDown;
  const at = (ms: number) => `${relSession(ms, now)} ${fmtTime(ms)}`;
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { feel("light"); setOpen(!open); }} style={s.fold}>
        <Text style={[s.foldTxt, { color: c.primaryPress }]}>{open ? copy.fit.hideMoves : copy.fit.showMoves}</Text>
        <Icon size={18} color={c.primaryPress} strokeWidth={2.4} />
      </Pressable>
      {open && (
        <View style={s.moves}>
          {tasks.filter((t) => moves.some((m) => m.taskId === t.id)).map((t) => (
            <View key={t.id} style={{ gap: 4 }}>
              <Text style={[s.small, { color: c.ink2 }]}><Text style={[s.moveName, { color: c.ink }]}>{t.title}</Text>{` · ${t.open ? copy.fit.noDeadline : whole(copy.fit.due(dueWhen(t.deadline, now)))}`}</Text>
              {moves.filter((m) => m.taskId === t.id).map((m) => {
                const to = m.to != null ? at(m.to) : copy.fit.joined;
                return (
                  <View key={m.oldId} accessible accessibilityLabel={`${at(m.from)} to ${to}`} style={s.move}>
                    <Text style={[s.moveTime, { color: c.ink2 }]}>{at(m.from)}</Text>
                    <ArrowRight size={12} color={c.ink2} />
                    <Text style={[s.moveTime, { color: c.ink }]}>{to}</Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * "This doesn't fit yet": what the task needs, what fits, and the ways to make it fit. Each option was
 * checked by re-planning (fitOptions), so whatever the user picks works. onChosen gets the option used; after one that
 * is not enough by itself the card stays, with what is left.
 */
export function FitCard({ taskId, onChosen, whenFits }: { taskId: string; onChosen: (opt: FitOption, startedNow: boolean) => void; /** shown when there is nothing to fix */ whenFits?: React.ReactNode }) {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments, calBlocks: s.calBlocks })));
  const t = plan.tasks.find((x) => x.id === taskId);
  const { need, fits, options } = useMemo(() => {
    const input = planInputOf(plan);
    if (!t || !input) return { need: 0, fits: 0, options: [] as FitOption[] };
    const need = Math.max(0, corrected(t) - t.doneMin);
    const planned = plan.sessions.filter((x) => x.taskId === t.id && isActive(x)).reduce((a, x) => a + (x.end - x.start) / MIN, 0);
    const short = Math.max(0, need - planned);
    // the recommended way first: only the best 3 show until "More ways", and using the rest day is always one of them
    const all = short > 0 ? fitOptions(input, t, short) : [];
    const options = [...all.filter((o) => o.recommended), ...all.filter((o) => !o.recommended)];
    const rest = options.findIndex((o) => o.id === "rest");
    if (rest >= TOP) options.splice(TOP - 1, 0, ...options.splice(rest, 1));
    return { need, fits: planned, options };
  }, [plan, t]);
  const [pick, setPick] = useState(0);
  const [more, setMore] = useState(false);
  const [helped, setHelped] = useState(false);
  if (!t || !options.length) return whenFits ? <>{whenFits}</> : null;
  const opt = options[Math.min(pick, options.length - 1)];
  // the user's own hours fit and only the margin is too long: say that, and show it on one bar
  const full = corrected(t), margin = full - t.estimate, room = full - (need - fits);
  const marginOnly = options.some((o) => o.margin != null);
  const day = whole(dueWhen(t.deadline, plan.now));
  const dur = (min: number) => whole(fmtDur(min));
  const lead = !marginOnly && helped ? copy.fit.leadLeft(quote(t.title), dur(need - fits), day) : !marginOnly ? copy.fit.lead(quote(t.title), dur(need), day, dur(fits), options.length)
    : room > t.estimate ? copy.fit.leadMargin(quote(t.title), dur(t.estimate), day, dur(margin), dur(full - room))
      : copy.fit.leadNoMargin(quote(t.title), dur(t.estimate), day, dur(margin));
  const use = () => {
    feel("light");
    const started = usePlan.getState().chooseFit(t.id, opt);
    if (opt.left && !opt.acceptRisk) { setHelped(true); setPick(0); setMore(false); } else onChosen(opt, started);
  };
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View style={s.lead}>
        <Halo state="explaining" size={36} />
        <Text style={[s.leadTxt, { color: c.ink }]}>{lead}</Text>
      </View>
      {marginOnly ? <MarginBar own={t.estimate} full={full} margin={opt.margin ?? margin} room={opt.margin != null ? room : full} /> : <View style={s.gap} accessible accessibilityLabel={`${copy.fit.needed} ${fmtDur(need)}, ${copy.fit.free} ${fmtDur(fits)}`}>
        {([[copy.fit.needed, need, c.accent], [copy.fit.free, fits, c.primary]] as const).map(([label, v, color]) => (
          <View key={label} style={s.gapRow}>
            <Text style={[s.gapLbl, { color: c.ink2 }]}>{label}</Text>
            <View style={[s.track, { backgroundColor: c.surfaceSunk }]}><View style={{ width: `${need ? Math.max(2, (v / need) * 100) : 0}%`, height: "100%", borderRadius: 4, backgroundColor: color }} /></View>
            <Text style={[s.gapVal, { color: c.ink }]}>{fmtDur(v)}</Text>
          </View>
        ))}
        <Text style={[s.small, { color: c.ink2 }]}>{copy.fit.short(fmtDur(need - fits))}</Text>
      </View>}
      <View accessibilityRole="radiogroup" accessibilityLabel={copy.fit.ways} style={{ gap: 8 }}>
        {(more ? options : options.slice(0, TOP)).map((o, i) => {
          const on = o === opt;
          return (
            // the fold sits beside the radio, not in it, so a screen reader can reach both
            <View key={o.id} style={[s.way, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primarySoft : c.surface }]}>
              <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { feel("light"); setPick(i); }} style={s.option}>
                <View style={[s.radio, { borderColor: on ? c.primary : c.lineStrong }]}>{on && <View style={[s.dot, { backgroundColor: c.primary }]} />}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={s.optHead}>
                    <Text style={[s.optTitle, { color: c.ink }]}>{together(o.title)}</Text>
                    {o.recommended && <View style={[s.tag, { backgroundColor: c.accentSoft }]}><Star size={11} color={c.onAccentSoft} fill={c.onAccentSoft} /><Text style={[s.tagTxt, { color: c.onAccentSoft }]}>{copy.fit.recommended}</Text></View>}
                  </View>
                  <Text style={[s.small, { color: c.ink2 }]}>{together(o.cost)}</Text>
                </View>
              </Pressable>
              {o.moves && <Moves moves={o.moves} tasks={plan.tasks} now={plan.now} />}
            </View>
          );
        })}
        {!more && options.length > TOP && (
          <Pressable accessibilityRole="button" onPress={() => { feel("light"); setMore(true); }} style={s.more}>
            <Text style={[s.moreTxt, { color: c.primaryPress }]}>{copy.fit.more(options.length - TOP)}</Text>
          </Pressable>
        )}
      </View>
      <Button size="lg" onPress={use}>{copy.fit.use}</Button>
    </View>
  );
}

const TOP = 3;

const s = StyleSheet.create({
  more: { minHeight: TOUCH, justifyContent: "center", paddingHorizontal: 4 },
  moreTxt: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold" },
  card: { gap: 14, padding: 16, borderRadius: radius.lg + 4, borderWidth: 1 },
  lead: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  leadTxt: { flex: 1, fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_600SemiBold" },
  bar: { height: 30, marginTop: 4 },
  part: { position: "absolute", top: 0, bottom: 0, borderRadius: 8 },
  own: { alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  ownTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_800ExtraBold" },
  limit: { position: "absolute", top: -6, bottom: -6, width: 3, marginLeft: -1.5, borderRadius: 2 },
  barText: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  gap: { gap: 8 },
  gapRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  gapLbl: { minWidth: 54, flexShrink: 0, fontSize: 13.5, fontFamily: "PlusJakartaSans_600SemiBold" },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden" },
  gapVal: { minWidth: 56, flexShrink: 0, textAlign: "right", fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  small: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  option: { flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 12, minHeight: TOUCH },
  way: { borderRadius: radius.md + 2, borderWidth: 1.5 },
  radio: { width: 20, height: 20, marginTop: 1, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  optHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  optTitle: { fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
  fold: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: TOUCH, marginTop: -8, paddingLeft: 44, paddingRight: 12 },
  foldTxt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  moves: { gap: 12, paddingHorizontal: 12, paddingBottom: 12 },
  move: { flexDirection: "row", alignItems: "center", gap: 6 },
  moveTime: { flex: 1, fontSize: 12, lineHeight: 17, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  moveName: { fontFamily: "PlusJakartaSans_700Bold" },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99 },
  tagTxt: { fontSize: 11, fontFamily: "PlusJakartaSans_700Bold" },
});
