import { ArrowRight, CalendarX2, Pin } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../copy";
import type { Command, Part } from "../ai/commands";
import { addDays, fmtDur, fmtTime, relSession, startOfDay, WD_LONG, weekday } from "../engine/time";
import { blockOf, dayLoad, planMove, previewBlock } from "../state/commands";
import { planInputOf, usePlan } from "../state/store";
import { quote } from "../state/voice";
import { feel } from "./feel";
import { Pill } from "./kit";
import { useTheme } from "./ThemeProvider";
import { radius } from "./theme";

const dayName = (d: number, now: number) => (d === startOfDay(now) ? "Today" : d === addDays(startOfDay(now), 1) ? "Tomorrow" : WD_LONG[weekday(d)]);
const partName = (p: Part | null) => (p === "evening" ? " evening" : p === "morning" ? " morning" : p === "afternoon" ? " afternoon" : "");

/**
 * A sentence that changes the plan (W13): what HALO understood and what will happen, before anything changes.
 * Unclear? One question (which day, which task), never a guess. Every change ends with Undo.
 */
export function CommandCard({ cmd, onDone }: { cmd: Command; onDone: () => void }) {
  const { c } = useTheme();
  const plan = usePlan(useShallow((s) => ({ now: s.now, profile: s.profile, tasks: s.tasks, sessions: s.sessions, commitments: s.commitments })));
  const input = useMemo(() => planInputOf(plan), [plan]);
  const now = plan.now;
  const [day, setDay] = useState<number | null>(cmd.day);
  const [taskId, setTaskId] = useState<string | null>(cmd.kind === "move" && cmd.matches.length === 1 ? cmd.matches[0].id : null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(startOfDay(now), i)), [now]);
  const ask = (q: string, pills: { key: string; label: string; on: () => void }[]) => (
    <>
      <Text style={[s.q, { color: c.ink }]}>{q}</Text>
      <View style={s.pills}>{pills.map((p) => <Pill key={p.key} onPress={() => { feel("light"); p.on(); }}>{p.label}</Pill>)}</View>
    </>
  );
  const dayPills = days.map((d) => ({ key: String(d), label: dayName(d, now), on: () => setDay(d) }));
  const go = (label: string, run: () => void, kind: "primary" | "soft" = "primary") => (
    <Pressable key={label} accessibilityRole="button" onPress={() => { feel("light"); run(); onDone(); }}
      style={({ pressed }) => [s.cta, { backgroundColor: kind === "soft" ? c.primarySoft : pressed ? c.primaryPress : c.primary }]}>
      <Text style={[s.ctaTxt, { color: kind === "soft" ? c.onPrimarySoft : c.onPrimary }]}>{label}</Text>
    </Pressable>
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
    if (!cmd.matches.length) body = <Text style={[s.q, { color: c.ink }]}>{copy.cmd.noTask(cmd.query)}</Text>;
    else if (!t) body = ask(copy.cmd.whichTask, cmd.matches.map((m) => ({ key: m.id, label: m.title, on: () => setTaskId(m.id) })));
    else if (day == null) body = ask(copy.cmd.whichDay, dayPills);
    else {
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
      else if (mv.reason === "late") body = ask(copy.cmd.tooLate(where, WD_LONG[weekday(t.deadline - 1)]), dayPills.filter((p) => Number(p.key) < t.deadline));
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
  kickerTxt: { fontSize: 12.5, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: 0.3 },
  title: { fontSize: 17, lineHeight: 23, fontFamily: "PlusJakartaSans_800ExtraBold" },
  q: { fontSize: 15.5, lineHeight: 22, fontFamily: "PlusJakartaSans_700Bold" },
  line: { fontSize: 14, lineHeight: 20, fontFamily: "PlusJakartaSans_500Medium" },
  small: { fontSize: 12.5, lineHeight: 17, fontFamily: "PlusJakartaSans_500Medium" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  moveRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  from: { fontSize: 14.5, fontFamily: "PlusJakartaSans_600SemiBold", textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  to: { fontSize: 14.5, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  pinRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  cta: { minHeight: 50, marginTop: 4, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  ctaTxt: { fontSize: 15.5, fontFamily: "PlusJakartaSans_800ExtraBold" },
});
