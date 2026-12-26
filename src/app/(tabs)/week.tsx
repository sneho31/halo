import { router } from "expo-router";
import { Check, ChevronLeft, ChevronRight } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { dayCapacity } from "../../engine/planner";
import { addDays, fmtDate, fmtDayDate, fmtDur, fmtTime, isClock12, minutesOfDay, mondayOf, planDay, WD, MIN, weekday } from "../../engine/time";
import { getDb } from "../../db/client";
import { getMeta, setMeta } from "../../db/repo";
import { planInputOf, usePlan } from "../../state/store";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { mix } from "../../ui/color";
import { feel } from "../../ui/feel";
import { Hatch } from "../../ui/Hatch";
import { ReminderCard } from "../../ui/ReminderCard";
import { TallPage } from "../../ui/TallPage";
import { taskStatus } from "../../ui/TaskCard";
import { useTheme } from "../../ui/ThemeProvider";
import { dayTasks, type DayTask } from "../../ui/week/model";
import { withClock } from "../../ui/withClock";
import { FADED, radius, space, TOUCH, type } from "../../ui/theme";

/** "0 h", "2 h", "3 h 15 m": a day's load always shows hours. */
const fmtH = (min: number) => { const m = Math.round(min); return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ""}`; };

/** One day of the small week: its name, a bar with a tick at the day's limit, and the date. Tapping it lists its tasks below. */
function DayCell({ d, load, cap, scale, today, rest, risk, on, onPress }: {
  d: number; load: number; cap: number; scale: number; today: boolean; rest: boolean; risk: boolean; on: boolean; onPress: () => void;
}) {
  const { c } = useTheme();
  const pct = (m: number) => `${Math.min(100, (m / scale) * 100)}%` as const;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      accessibilityLabel={`${today ? `${copy.week.today}, ` : ""}${fmtDayDate(d)}, ${rest ? copy.week.rest : `${copy.week.of(fmtH(load), fmtH(cap))}${load >= cap && cap > 0 ? `, ${copy.week.full.toLowerCase()}` : ""}`}`}
      style={[s.cell, on && { backgroundColor: c.primarySoft }]}>
      <Text maxFontSizeMultiplier={1.3} style={[s.day, { color: on ? c.onPrimarySoft : c.ink2 }]}>{WD[weekday(d)]}</Text>
      <View style={[s.bar, { backgroundColor: rest ? "transparent" : on ? mix(c.primarySoft, c.surface, 0.7) : c.surfaceSunk }, rest && { overflow: "hidden" }]}>
        {rest ? <Hatch color={c.line} period={8} stripe={4} /> : (
          <>
            <View style={[s.fill, { height: pct(load), backgroundColor: risk ? c.accent : c.primary }]} />
            <View style={[s.limit, { bottom: pct(cap), backgroundColor: c.ink2 }]} />
          </>
        )}
      </View>
      <View style={[s.date, today && { backgroundColor: c.primary }]}>
        <Text maxFontSizeMultiplier={1.3} style={[s.dateTxt, { color: today ? c.onPrimary : c.ink }]}>{new Date(d).getDate()}</Text>
      </View>
    </Pressable>
  );
}

/** One task of the chosen day. It opens the same full page as on the Tasks tab. One that is done fades, like on Today. */
function TaskRow({ r, risk }: { r: DayTask; risk: boolean }) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const t = r.task;
  const strip = t.type === "focus" ? c.typeFocus : t.type === "routine" ? c.typeRoutine : c.typeLearning;
  const sub = r.at == null ? copy.week.dueBy(minutesOfDay(t.deadline) % 1439 === 0 ? null : fmtTime(t.deadline))
    : [r.sessions > 1 ? copy.week.inSessions(fmtDur(r.minutes), r.sessions) : fmtDur(r.minutes), r.done ? copy.taskPage.done : r.due ? copy.week.due : ""].filter(Boolean).join(" · ");
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/task/[id]", params: { id: t.id } })}
      style={({ pressed }) => [s.task, { backgroundColor: c.surface, opacity: (r.done ? FADED : 1) * (pressed ? 0.92 : 1) }, c.flat ? { borderWidth: 1, borderColor: c.line } : !r.done && s.shadow]}>
      <View style={[s.strip, { backgroundColor: strip }]} />
      <Text style={[s.time, { color: c.ink2, width: (isClock12() ? 62 : 44) * fontScale }]}>{r.at == null ? copy.week.due : fmtTime(r.at)}</Text>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={[s.taskTitle, { color: r.done ? c.ink2 : c.ink }]}>{t.title}</Text>
        <Text style={[s.taskSub, { color: c.ink3 }]}>{sub}</Text>
      </View>
      {risk ? <Badge status="risk" /> : r.done && <Check size={18} color={c.primary} strokeWidth={2.6} />}
    </Pressable>
  );
}

/** The clock format is part of the screen's identity: switching 12/24-hour re-draws every time on it.
    (Times are formatted outside React, so the compiler's caching can't see the setting change.) */

function Week() {
  const { c } = useTheme();
  const plan = usePlan(useShallow((st) => ({ now: st.now, profile: st.profile, tasks: st.tasks, sessions: st.sessions, commitments: st.commitments, calBlocks: st.calBlocks })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);   // the day the user tapped; none = today, or the first day of another week
  const turn = (to: number) => { setOffset(to); setPicked(null); };
  // how to read the bars: told on the first visit only, then it is just clutter
  const [explain] = useState(() => getMeta(getDb(), "weekExplained") !== "1");
  useEffect(() => { setMeta(getDb(), "weekExplained", "1"); }, []);
  const { now } = plan;
  const mon = addDays(mondayOf(planDay(now)), offset * 7);

  const rows = useMemo(() => {
    if (!input) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(mon, i);
      const load = plan.sessions.filter((x) => planDay(x.start) === d && x.state !== "moved").reduce((a, x) => a + (x.end - x.start) / MIN, 0);
      const cap = dayCapacity(d, input);
      return { d, load, cap: cap.capacity, rest: cap.rest && load === 0 };
    });
  }, [input, mon, plan.sessions]);
  const total = rows.reduce((a, r) => a + r.load, 0);
  const capTotal = rows.reduce((a, r) => a + r.cap, 0);
  const scale = Math.max(60, ...rows.map((r) => Math.max(r.load, r.cap))) * 1.12;   // the highest limit sits a little under the top
  const due = plan.tasks.filter((t) => !t.done && !t.open && t.deadline >= mon && t.deadline < addDays(mon, 7)).sort((a, b) => a.deadline - b.deadline);
  // tasks due this week that don't fully fit: their deadline day shows "At risk", in apricot, never red
  const risky = due.filter((t) => taskStatus(t, plan.sessions) === "risk");
  const riskDays = new Set(risky.map((t) => planDay(t.deadline - 1)));
  const today = planDay(now);
  const sel = rows.find((r) => r.d === (picked ?? today)) ?? rows[0];
  const mine = usePlan((st) => st.mine).filter((r) => sel && planDay(r.at) === sel.d);
  const any = usePlan((st) => st.mine.some((r) => planDay(r.at) >= mon && planDay(r.at) < addDays(mon, 7)));
  const list = useMemo(() => (sel ? dayTasks(plan.tasks, plan.sessions, sel.d) : []), [plan.tasks, plan.sessions, sel]);

  const nav = (
    <View style={s.nav}>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.week.prev} disabled={offset <= 0} onPress={() => turn(offset - 1)} style={[s.iconBtn, offset <= 0 && { opacity: 0.35 }]}>
        <ChevronLeft size={20} color={c.ink2} />
      </Pressable>
      <Text maxFontSizeMultiplier={1.4} style={[s.range, { color: c.ink }]}>{`${fmtDate(mon)} – ${fmtDate(addDays(mon, 6))}`}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.week.next} disabled={offset >= 2} onPress={() => turn(offset + 1)} style={[s.iconBtn, offset >= 2 && { opacity: 0.35 }]}>
        <ChevronRight size={20} color={c.ink2} />
      </Pressable>
    </View>
  );

  const sum = <><Text style={[s.total, { color: c.ink }]}>{fmtDur(total)}</Text>{copy.week.plannedOf(fmtDur(capTotal))}</>;

  return (
    <TallPage tab gap={space[4]} title={offset === 0 ? copy.week.thisWeek : offset === 1 ? copy.week.nextWeek : copy.week.inWeeks(offset)} sub={sum}>
      {risky.length > 0 && (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/fit/[id]", params: { id: risky[0].id } })}
          style={({ pressed }) => [s.riskNote, { backgroundColor: c.accentSoft, opacity: pressed ? 0.8 : 1 }]}>
          <Text style={[s.riskTxt, { color: c.onAccentSoft }]}>{copy.week.riskNote(risky.length, risky[0].title)}</Text>
          <Text style={[s.riskLink, { color: c.onAccentSoft }]}>{copy.fit.open} ›</Text>
        </Pressable>
      )}
      <View style={[s.week, { backgroundColor: c.surface }, c.flat ? { borderWidth: 1, borderColor: c.line } : s.shadow]}>
        {nav}
        <View style={s.days}>
          {rows.map((r) => (
            <DayCell key={r.d} d={r.d} load={r.load} cap={r.cap} scale={scale} today={r.d === today} rest={r.rest && !riskDays.has(r.d)} risk={riskDays.has(r.d)}
              on={r === sel} onPress={() => { feel("light"); setPicked(r.d); }} />
          ))}
        </View>
      </View>
      {explain && <Text style={[s.explain, { color: c.ink2 }]}>{copy.week.explain}</Text>}
      {total === 0 && due.length === 0 && !any ? (
        <View style={[s.emptyCard, { backgroundColor: c.surface, borderColor: c.line }, c.flat && { borderWidth: 1 }]}>
          {offset === 0 && <Text style={[s.emptyTitle, { color: c.ink }]}>{copy.empty.week.title}</Text>}
          <Text style={[s.emptyTxt, { color: c.ink2 }]}>{offset === 0 ? copy.empty.week.body : copy.empty.weekNext}</Text>
          {offset === 0 && (
            <Button onPress={() => router.push("/add")}>{copy.empty.week.action}</Button>
          )}
        </View>
      ) : sel && (
        <View style={{ gap: space[2] }}>
          <View style={s.dayHead}>
            <Text accessibilityRole="header" style={[s.dayTitle, { color: c.ink }]}>{sel.d === today ? `${copy.week.today}, ` : ""}{fmtDayDate(sel.d)}</Text>
            {!(sel.rest && !list.length && !mine.length) && (
              <Text style={[s.dayLoad, { color: c.ink2 }]}>{sel.rest ? copy.week.rest : copy.week.of(fmtH(sel.load), fmtH(sel.cap))}{sel.load >= sel.cap && sel.cap > 0 ? ` · ${copy.week.full}` : ""}</Text>
            )}
          </View>
          {list.map((r) => <TaskRow key={r.task.id} r={r} risk={taskStatus(r.task, plan.sessions) === "risk"} />)}
          {mine.map((r) => <ReminderCard key={r.id} r={r} now={now} day />)}
          {!list.length && !mine.length && <Text style={[s.emptyTxt, { color: c.ink2 }]}>{sel.rest ? copy.taskPage.rest : copy.week.nothing}</Text>}
        </View>
      )}
    </TallPage>
  );
}

const s = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center" },
  range: { flex: 1, textAlign: "center", fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  emptyCard: { gap: 12, padding: 16, borderRadius: radius.lg, marginBottom: 6 },
  emptyTitle: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_800ExtraBold" },
  emptyTxt: { fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium" },
  riskNote: { gap: 4, padding: 14, borderRadius: radius.md + 2, marginBottom: 6 },
  riskTxt: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  riskLink: { fontSize: 13.5, fontFamily: "PlusJakartaSans_800ExtraBold" },
  iconBtn: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: "center", justifyContent: "center" },
  total: { fontSize: 17, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  explain: { marginTop: -space[1], ...type.small },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  week: { paddingTop: 2, paddingBottom: 8, paddingHorizontal: 6, borderRadius: 22 },
  days: { flexDirection: "row", gap: 2 },
  cell: { flex: 1, alignItems: "center", gap: 7, paddingTop: 9, paddingBottom: 8, borderRadius: 15 },
  day: { fontSize: 13, lineHeight: 16, fontFamily: "PlusJakartaSans_700Bold" },
  bar: { width: 14, height: 86, borderRadius: 7 },
  fill: { position: "absolute", left: 0, right: 0, bottom: 0, borderRadius: 7 },
  limit: { position: "absolute", left: -4, right: -4, height: 2, marginBottom: -1, borderRadius: 2 },
  date: { minWidth: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  dateTxt: { fontSize: 14, lineHeight: 18, includeFontPadding: false, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  dayHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 8, marginTop: 2 },
  dayTitle: { fontSize: 18, lineHeight: 24, fontFamily: "PlusJakartaSans_800ExtraBold" },
  dayLoad: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  task: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingVertical: 8, paddingLeft: 16, paddingRight: 14, borderRadius: 16 },
  strip: { position: "absolute", left: 0, top: 12, bottom: 12, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  time: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  taskTitle: { fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
  taskSub: { fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
});

export default withClock(Week);
