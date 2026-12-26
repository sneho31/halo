import { ArrowRight, CalendarX2, Pin } from "lucide-react-native";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import { Halo } from "../mascot/Halo";
import { Button } from "./Button";
import type { Command, Part } from "../ai/commands";
import { addDays, atMinutes, fmtDur, fmtTime, minutesOfDay, relDay, relSession, startOfDay, WD_LONG, weekday } from "../engine/time";
import type { Task } from "../engine/types";
import { blockOf, dayLoad, planMove, previewBlock } from "../state/commands";
import { planInputOf, usePlan } from "../state/store";
import { quote } from "../state/voice";
import { feel } from "./feel";
import { Pill } from "./kit";
import { useTheme } from "./ThemeProvider";
import { radius } from "./theme";

const dayName = (d: number, now: number) => (d === startOfDay(now) ? "Today" : d === addDays(startOfDay(now), 1) ? "Tomorrow" : WD_LONG[weekday(d)]);
/** The new deadline: the time that was said, or the time of day it had. Without one, all of that day. */
const dueOn = (t: Task, day: number, min: number | null, now: number) => {
  const at = atMinutes(day, min ?? (t.open ? 1439 : minutesOfDay(t.deadline) || 1439));
  return at > now ? at : atMinutes(day, 1439);
};
const partName = (p: Part | null) => (p === "evening" ? " evening" : p === "morning" ? " morning" : p === "afternoon" ? " afternoon" : "");

/**
 * A sentence that changes the plan: what HALO understood and what will happen, before anything changes.
 * Unclear? One question (which day, which task), never a guess. Every change ends with Undo.
 */
export function CommandCard({ cmd, onDone }: { cmd: Command; onDone: () => void }) {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments, calBlocks: s.calBlocks })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const now = plan.now;
  const [day, setDay] = useState<number | null>(cmd.day);
  const [taskId, setTaskId] = useState<string | null>(cmd.kind !== "block" && cmd.matches.length === 1 ? cmd.matches[0].id : null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(startOfDay(now), i)), [now]);
  const ask = (q: string, pills: { key: string; label: string; on: () => void }[]) => (
    <>
      <Text style={[s.q, { color: c.ink }]}>{q}</Text>
      <View style={s.pills}>{pills.map((p) => <Pill key={p.key} onPress={() => { feel("light"); p.on(); }}>{p.label}</Pill>)}</View>
    </>
  );
  const dayPills = days.map((d) => ({ key: String(d), label: dayName(d, now), on: () => setDay(d) }));
  const go = (label: string, run: () => void, kind: "primary" | "soft" = "primary") => (
    <Button key={label} size="lg" kind={kind === "soft" ? "tonal" : "fill"} style={{ marginTop: 4 }} onPress={() => { feel("light"); run(); onDone(); }}>{label}</Button>
  );

  let body: React.ReactNode = null;
  if (!input) body = null;
  else if (cmd.kind === "block") {
    if (day == null) body = ask(copy.cmd.whichDay, dayPills);
    else {
      const block = blockOf(cmd.title, day, cmd.part);
      const pre = previewBlock(input, block, cmd.useNextFree);
      const n = pre.moves.length;
      body = (
        <>
          <Text style={[s.title, { color: c.ink }]}>{copy.cmd.blockTitle(cmd.title, dayName(day, now) + partName(cmd.part === "day" ? null : cmd.part), cmd.part === "day")}</Text>
          <Text style={[s.line, { color: c.ink2 }]}>{n ? copy.cmd.willMove(n) : copy.cmd.nothingThere}</Text>
          {pre.unplaced > 0 && <Text style={[s.line, { color: c.onAccentSoft }]}>{copy.cmd.someRisk}</Text>}
          {cmd.useNextFree && <Text style={[s.line, { color: c.ink2 }]}>{pre.restDay != null ? copy.cmd.restDay(WD_LONG[weekday(pre.restDay)]) : copy.cmd.noRestDay}</Text>}
          {go(copy.cmd.apply, () => usePlan.getState().runBlock(block, cmd.useNextFree))}
        </>
      );
    }
  } else {
    const t = plan.tasks.find((x) => x.id === taskId);
    // no task by that name: he is puzzled
    if (!cmd.matches.length) body = <View style={s.puzzled}><Halo state="puzzled" size={28} /><Text style={[s.q, s.shrink, { color: c.ink }]}>{copy.cmd.noTask(cmd.query)}</Text></View>;
    else if (!t) body = ask(copy.cmd.whichTask, cmd.matches.map((m) => ({ key: m.id, label: m.title, on: () => setTaskId(m.id) })));
    else if (day == null) body = ask(copy.cmd.whichDay, dayPills);
    else if (cmd.kind === "due") {
      const at = dueOn(t, day, cmd.min, now), only = planMove(input, t.id, day, null), from = t.open ? copy.taskPage.noDeadline : relDay(t.deadline - 1, now);
      body = (
        <>
          <Text style={[s.title, { color: c.ink }]}>{copy.cmd.dueTitle(quote(t.title))}</Text>
          <View style={s.moveRow}>
            <Text style={[s.from, { color: c.ink3 }]}>{from}</Text>
            <ArrowRight size={14} color={c.ink3} />
            <Text style={[s.to, { color: c.ink }]}>{relDay(day, now)}{minutesOfDay(at) < 1439 ? `, ${fmtTime(at)}` : ""}</Text>
          </View>
          {go(copy.cmd.dueIt, () => usePlan.getState().editTask(t.id, { deadline: at, open: false }))}
          {only.ok && go(copy.cmd.onlySession(`${relSession(only.to.start, now)} ${fmtTime(only.to.start)}`), () => usePlan.getState().runMove(only.session.id, only.to.start), "soft")}
        </>
      );
    } else {
      const mv = planMove(input, t.id, day, cmd.part);
      const where = `${dayName(day, now)}${partName(cmd.part)}`;
      if (mv.ok) {
        body = (
          <>
            <Text style={[s.title, { color: c.ink }]}>{copy.cmd.moveTitle(quote(t.title))}</Text>
            <View style={s.moveRow}>
              <Text style={[s.from, { color: c.ink3 }]}>{relSession(mv.session.start, now)} {fmtTime(mv.session.start)}</Text>
              <ArrowRight size={14} color={c.ink3} />
              <Text style={[s.to, { color: c.ink }]}>{relSession(mv.to.start, now)} {fmtTime(mv.to.start)}</Text>
            </View>
            <View style={s.pinRow}><Pin size={13} color={c.ink3} /><Text style={[s.small, { color: c.ink3 }]}>{copy.move.pinNote}</Text></View>
            {go(copy.cmd.moveIt, () => usePlan.getState().runMove(mv.session.id, mv.to.start))}
          </>
        );
      } else if (mv.reason === "none") body = <Text style={[s.q, { color: c.ink }]}>{copy.cmd.nothingToMove(quote(t.title))}</Text>;
      // after the deadline: often it is the deadline they mean, so that comes first
      else if (mv.reason === "late") body = (
        <>
          <Text style={[s.title, { color: c.ink }]}>{copy.cmd.tooLate(where, WD_LONG[weekday(t.deadline - 1)])}</Text>
          {go(copy.cmd.moveDue, () => usePlan.getState().editTask(t.id, { deadline: dueOn(t, day, null, now), open: false }))}
          {ask(copy.cmd.orEarlier, dayPills.filter((p) => Number(p.key) < t.deadline))}
        </>
      );
      else {
        const { load, cap } = dayLoad(input, day);
        body = (
          <>
            <Text style={[s.title, { color: c.ink }]}>{copy.cmd.full(where, fmtDur(load), fmtDur(cap))}</Text>
            {mv.other && go(copy.cmd.otherTime(`${relSession(mv.other.start, now)} ${fmtTime(mv.other.start)}`), () => usePlan.getState().runMove(mv.session!.id, mv.other!.start))}
            {mv.longer && go(copy.cmd.longer(dayName(day, now), fmtTime(mv.longer.slot.start)), () => usePlan.getState().runMove(mv.session!.id, mv.longer!.slot.start, { day, cap: mv.longer!.cap }), mv.other ? "soft" : "primary")}
          </>
        );
      }
    }
  }
  return (
    <View style={[s.card, { backgroundColor: c.surfaceTint, borderColor: c.line }, c.flat && { borderWidth: 1 }]} accessibilityLabel={copy.cmd.label}>
      <View style={s.kicker}><CalendarX2 size={14} color={c.primaryPress} /><Text style={[s.kickerTxt, { color: c.primaryPress }]}>{copy.cmd.label}</Text></View>
      {body}
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 10, marginTop: 16, padding: 16, borderRadius: radius.lg + 4 },
  kicker: { flexDirection: "row", alignItems: "center", gap: 6 },
  kickerTxt: { fontSize: 12, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: 0.3 },
  title: { fontSize: 16, lineHeight: 22, fontFamily: "PlusJakartaSans_800ExtraBold" },
  q: { fontSize: 15, lineHeight: 21, fontFamily: "PlusJakartaSans_700Bold" },
  puzzled: { flexDirection: "row", alignItems: "center", gap: 10 },
  shrink: { flexShrink: 1 },
  line: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
  small: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_500Medium" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  moveRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  from: { fontSize: 15, fontFamily: "PlusJakartaSans_600SemiBold", textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  to: { fontSize: 15, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  pinRow: { flexDirection: "row", alignItems: "center", gap: 6 },
});
