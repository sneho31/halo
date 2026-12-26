import { router } from "expo-router";
import { ArrowRight, Check, Flag, Play, Pin, PinOff, RotateCcw, SlidersHorizontal } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as copy from "../../copy";
import { corrected, isActive, marginSteps, ownShort } from "../../engine/planner";
import { fmtDate, fmtDur, planDay, WD, WD_LONG, weekday } from "../../engine/time";
import type { Session, Task } from "../../engine/types";
import { usePlan } from "../../state/store";
import { mix } from "../color";
import { feel } from "../feel";
import { Pill } from "../kit";
import { focusOf } from "../sessionStatus";
import { Sessions } from "../SessionList";
import { Button as Btn } from "../Button";
import { useTheme } from "../ThemeProvider";
import { columns, isDone, lenMin } from "./model";

/** The app's one button, under the name the task page has always used. */
export { Btn };

export function Card({ children, soft }: { children: ReactNode; soft?: boolean }) {
  const { c } = useTheme();
  return <View style={[p.card, { backgroundColor: soft ? c.surfaceTint : c.surface }, c.flat ? { borderWidth: 1, borderColor: c.line } : p.shadow]}>{children}</View>;
}

function Key({ color, dashed, children }: { color: string; dashed?: boolean; children: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={p.key}>
      <View style={[p.sw, dashed ? { borderWidth: 1.5, borderStyle: "dashed", borderColor: color } : { backgroundColor: color }]} />
      <Text style={[p.keyTxt, { color: c.ink2 }]}>{children}</Text>
    </View>
  );
}

/** The plan as a picture: progress, then one bar per day up to the deadline. Tapping a day reads it out and jumps to it. */
export function PlanCard({ t, all, total, now, onDay, onEdit }: { t: Task; all: Session[]; total: number; now: number; onDay: (d: number) => void; onEdit: () => void }) {
  const { c } = useTheme();
  const rest = usePlan((s) => s.profile?.restDays) ?? [];
  const cols = columns(t, all, now, rest);
  const today = planDay(now);
  const [sel, setSel] = useState(() => (cols.find((x) => x.day === today) ?? cols.find((x) => x.planned > 0) ?? cols[0])?.day ?? today);
  const max = Math.max(60, ...cols.map((x) => x.done + x.planned));
  const done = Math.min(total, t.doneMin);
  const cur = cols.find((x) => x.day === sel);
  const n = all.length;
  const read = (x: (typeof cols)[number]) => x.spare ? copy.taskPage.spare : x.rest && x.done + x.planned === 0 ? copy.taskPage.rest
    : x.done + x.planned === 0 ? copy.taskPage.nothingThisDay
    : [x.planned ? `${fmtDur(x.planned)} planned` : "", x.done ? `${fmtDur(x.done)} done` : ""].filter(Boolean).join(" · ");
  return (
    <Card>
      <View style={p.between}>
        <Text style={[p.hero, { color: c.ink2 }]}><Text style={[p.heroBig, { color: c.ink }]}>{fmtDur(done)}</Text> done</Text>
        <Text style={[p.strong, { color: c.ink2 }]}>{t.done ? "Finished" : `${fmtDur(Math.max(0, total - done))} to go`}</Text>
      </View>
      <View accessible accessibilityLabel={`${fmtDur(done)} of ${fmtDur(total)} done`} style={[p.meter, { backgroundColor: c.flat ? c.line : c.surfaceSunk }]}>
        <View style={{ height: "100%", borderRadius: 99, width: `${(done / total) * 100}%`, backgroundColor: c.chartDone }} />
      </View>
      <View style={[p.rule, { borderTopColor: c.line }]}>
        {cur && (
          <Text accessibilityLiveRegion="polite" style={[p.read, { color: c.ink2 }]}>
            <Text style={[p.bold, { color: c.ink }]}>{cur.day === today ? "Today" : `${WD_LONG[weekday(cur.day)]} ${fmtDate(cur.day)}`}</Text> · {read(cur)}
          </Text>
        )}
        <View style={p.plot}>
          {cols.map((x) => {
            const on = x.day === sel;
            const h = (m: number) => Math.max(m ? 5 : 0, (m / max) * 84);
            return (
              <Pressable key={x.day} accessibilityRole="button" accessibilityState={{ selected: on }}
                accessibilityLabel={`${WD_LONG[weekday(x.day)]} ${fmtDate(x.day)}: ${read(x)}${x.due && !t.open ? ", due" : ""}`}
                onPress={() => { setSel(x.day); if (x.done + x.planned > 0) onDay(x.day); }}
                style={[p.col, on && { backgroundColor: c.surfaceSunk }]}>
                <View style={p.bars}>
                  {x.spare ? <View style={[p.spare, { borderColor: c.lineStrong }]} /> : (
                    <>
                      {x.planned > 0 && <View style={[p.bar, { height: h(x.planned), backgroundColor: c.chartPlan }]} />}
                      {x.done > 0 && <View style={[p.bar, { height: h(x.done), marginTop: x.planned ? 2 : 0, backgroundColor: c.chartDone }]} />}
                    </>
                  )}
                </View>
                <Text numberOfLines={1} style={[p.colName, { color: x.day === today ? c.primary : c.ink2 }]}>{x.day === today ? "Today" : WD[weekday(x.day)]}</Text>
                {x.due && !t.open ? <View style={p.due}><Flag size={10} color={c.accentStrong} /><Text style={[p.colDate, { color: c.ink }]}>Due</Text></View>
                  : <Text style={[p.colDate, { color: c.ink3 }]}>{new Date(x.day).getDate()}</Text>}
              </Pressable>
            );
          })}
        </View>
        <View style={p.keys}>
          {cols.some((x) => x.done > 0) && <Key color={c.chartDone}>Done</Key>}
          <Key color={c.chartPlan}>Planned</Key>
          {cols.some((x) => x.spare) && <Key color={c.lineStrong} dashed>Spare day</Key>}
        </View>
      </View>
      <View style={[p.rule, p.between, { borderTopColor: c.line, alignItems: "center" }]}>
        <Text style={[p.read, { color: c.ink2, flexShrink: 1 }]}>
          {n ? <><Text style={[p.bold, { color: c.ink }]}>{n} session{n === 1 ? "" : "s"}</Text>{n > 1 ? `, ~${fmtDur(Math.round(all.reduce((m, x) => m + lenMin(x), 0) / n / 5) * 5)} each` : ""}</> : copy.taskPage.noSessions}
          {t.urgent || t.sessions ? `\n${[t.urgent ? copy.add.urgent : "", t.sessions ? "Count set by you" : ""].filter(Boolean).join(" · ")}` : ""}
        </Text>
        {!t.done && <Btn kind="tonal" icon={SlidersHorizontal} onPress={onEdit}>{copy.taskPage.editTitle}</Btn>}
      </View>
    </Card>
  );
}

/**
 * Why the plan is longer than the estimate (people underestimate big jobs: Buehler et al., 1994), and the place to
 * keep less of that margin, or HALO's usual one again.
 */
export function MarginCard({ t, all, total }: { t: Task; all: Session[]; total: number }) {
  const { c } = useTheme();
  const [change, setChange] = useState(false);
  const margin = t.margin ?? Math.max(0, total - t.estimate);
  const usual = Math.max(0, corrected({ ...t, margin: undefined }) - t.estimate);
  if (!margin && !usual) return null;
  const why = t.estimate <= 60 ? copy.taskPage.whySmall : t.estimate <= 240 ? copy.taskPage.whyMedium : copy.taskPage.whyBig;
  const planned = all.reduce((n, x) => n + (isActive(x) ? lenMin(x) : 0), 0);
  const short = t.done || t.open || ownShort(t, all) > 0 ? 0 : total - t.doneMin - planned;   // at risk says it already
  const steps = t.done ? [] : marginSteps(t);
  const pale = mix(c.chartPlan, c.surface, 0.6);
  return (
    <Card>
      <Text style={[p.h3, { color: c.ink }]}>Why {fmtDur(total)}?</Text>
      <View accessible accessibilityLabel={`Your estimate ${fmtDur(t.estimate)} plus ${fmtDur(margin)} margin`} style={p.seg}>
        <View style={{ flex: t.estimate, backgroundColor: c.chartPlan }} />
        {margin > 0 && <View style={{ flex: margin, backgroundColor: pale, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.chartPlan }} />}
      </View>
      <View style={p.keys}>
        <Key color={c.chartPlan}>Your estimate {fmtDur(t.estimate)}</Key>
        {margin > 0 && <Key color={c.chartPlan} dashed>Margin {fmtDur(margin)}</Key>}
      </View>
      <Text style={[p.read, { color: c.ink2, marginTop: 10 }]}>
        {t.margin == null ? why + copy.taskPage.whyEnd : margin ? copy.taskPage.marginTrimmed(fmtDur(usual), fmtDur(margin)) : copy.taskPage.marginOut(fmtDur(usual))}
        {short >= 15 ? ` ${copy.taskPage.marginShort(fmtDur(short))}` : ""}
      </Text>
      {steps.length > 0 && (change ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={copy.taskPage.howMuchMargin} style={[p.acts, { marginTop: 12 }]}>
          {steps.map((m) => (
            <Pill key={m} pressed={m === margin} onPress={() => { feel("light"); if (m !== margin) usePlan.getState().editTask(t.id, { margin: m === usual ? null : m }); }}>
              {m === 0 ? copy.taskPage.marginNone : fmtDur(m)}
            </Pill>
          ))}
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => { feel("light"); setChange(true); }} hitSlop={6} style={[p.link, { alignSelf: "flex-start", marginTop: 4 }]}>
          <Text style={[p.linkTxt, { color: c.primaryPress }]}>{copy.taskPage.changeMargin}</Text>
        </Pressable>
      ))}
    </Card>
  );
}

/** One day's sessions: the chosen one in words, then all of them. Tapping one opens its reason and actions. */
export function DayStrip({ day, label, near, list, all, nextId, now, open, onOpen }: {
  day: number; label: string; near: boolean; list: Session[]; all: Session[]; nextId?: string; now: number; open: string | null; onOpen: (id: string) => void;
}) {
  const { c } = useTheme();
  const { finishSession, pinSession } = usePlan.getState();
  const mins = list.reduce((n, x) => n + lenMin(x), 0);
  const sel = list.find((x) => x.id === open);
  const [last, setLast] = useState<string | null>(null);
  const shown = list.findIndex((x) => x.id === (open ?? last));
  const [more, setMore] = useState(false);
  const tag = (text: string, next?: boolean) => <View key={text} style={[p.tag, { backgroundColor: next ? c.accentSoft : c.surface }]}><Text style={[p.tagTxt, { color: next ? c.onAccentSoft : c.ink2 }]}>{text}</Text></View>;
  return (
    <Card>
      <View style={[p.between, { alignItems: "center", marginBottom: 12 }]}>
        <Text style={[p.day, { color: c.ink }]}>{label}{near && <Text style={{ color: c.ink3, fontFamily: "PlusJakartaSans_600SemiBold" }}> · {fmtDate(day)}</Text>}</Text>
        <Text style={[p.keyTxt, { color: c.ink2 }]}>{list.length} session{list.length === 1 ? "" : "s"} · {fmtDur(mins)}</Text>
      </View>
      <Sessions list={list} all={all} now={now} sel={shown >= 0 ? shown : focusOf(list, now)} onSel={(i) => { setLast(list[i].id); onOpen(list[i].id); }} />
      {sel && (
        <View style={[p.panel, { backgroundColor: mix(c.surface, c.primarySoft, 0.55), borderColor: mix(c.surface, c.primary, 0.14) }]}>
          {(sel.id === nextId || sel.pinned || sel.movedFrom != null) && (
            <View style={p.tags}>
              {sel.id === nextId && tag("Next", true)}
              {sel.pinned && tag("Pinned")}
              {sel.movedFrom != null && tag("Moved")}
            </View>
          )}
          <Text style={[p.read, { color: c.ink }]}>{sel.reason}</Text>
          {more && sel.more.map((m) => <Text key={m} style={[p.read, { color: c.ink2 }]}>· {m}</Text>)}
          {sel.more.length > 0 && (
            <View style={p.acts}>
              <Pressable accessibilityRole="button" onPress={() => setMore(!more)} style={p.link}><Text style={[p.linkTxt, { color: c.primaryPress }]}>{more ? copy.move.less : copy.move.more}</Text></Pressable>
            </View>
          )}
          <View style={p.acts}>
            {isDone(sel) && <Btn kind="outline" icon={RotateCcw} onPress={() => finishSession(sel.id, false)}>Not done yet</Btn>}
            {isActive(sel) && <Btn icon={Play} onPress={() => { usePlan.getState().startFocus(sel.id); router.push("/focus"); }}>{copy.focus.start}</Btn>}
            {isActive(sel) && <Btn kind="outline" icon={Check} onPress={() => finishSession(sel.id, true)}>Session done</Btn>}
            {isActive(sel) && <Btn kind="outline" icon={ArrowRight} onPress={() => router.push({ pathname: "/move/[id]", params: { id: sel.id } })}>{copy.move.title.split(" ")[0]}</Btn>}
            {isActive(sel) && <Btn kind="outline" icon={sel.pinned ? PinOff : Pin} onPress={() => pinSession(sel.id, !sel.pinned)}>{sel.pinned ? "Unpin" : "Pin"}</Btn>}
          </View>
        </View>
      )}
    </Card>
  );
}

const B = "PlusJakartaSans_700Bold", X = "PlusJakartaSans_800ExtraBold", M = "PlusJakartaSans_500Medium", S = "PlusJakartaSans_600SemiBold";
export const p = StyleSheet.create({
  card: { padding: 16, borderRadius: 20 },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
  hero: { fontSize: 15, fontFamily: S }, heroBig: { fontSize: 28, fontFamily: X }, strong: { fontSize: 13.5, fontFamily: B }, bold: { fontFamily: X },
  meter: { height: 10, marginTop: 10, borderRadius: 99, overflow: "hidden" },
  rule: { marginTop: 16, paddingTop: 14, borderTopWidth: 1 },
  read: { fontSize: 13.5, lineHeight: 20, fontFamily: M },
  plot: { flexDirection: "row", gap: 2, marginTop: 8 },
  col: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 10 },
  bars: { height: 88, justifyContent: "flex-end", alignSelf: "stretch", paddingHorizontal: "18%" },
  bar: { borderRadius: 5 }, spare: { height: 26, borderRadius: 5, borderWidth: 1.5, borderStyle: "dashed" },
  colName: { marginTop: 6, fontSize: 11, fontFamily: B }, colDate: { fontSize: 11, fontFamily: S }, due: { flexDirection: "row", alignItems: "center", gap: 2 },
  keys: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6, marginTop: 10 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 }, sw: { width: 11, height: 11, borderRadius: 3 }, keyTxt: { fontSize: 12, fontFamily: S },
  h3: { fontSize: 15, fontFamily: X }, seg: { flexDirection: "row", gap: 2, height: 16, marginTop: 10, borderRadius: 6, overflow: "hidden" },
  day: { fontSize: 15, fontFamily: X },
  panel: { gap: 10, marginTop: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }, tagTxt: { fontSize: 12, fontFamily: B },
  acts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  link: { minHeight: 36, justifyContent: "center" }, linkTxt: { fontSize: 13.5, fontFamily: B },
});
