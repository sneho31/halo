import { BookOpen, Check, Coffee, Lock, Repeat, Target } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";
import { fmtDur, fmtRange, fmtTime, isClock12, MIN } from "../../engine/time";
import type { TaskType } from "../../engine/types";
import { mix } from "../color";
import { Hatch } from "../Hatch";
import { focusOf } from "../pulse";
import * as copy from "../../copy";
import { movedLabel, Sessions } from "../SessionPulse";
import { Tidying } from "../Tidying";
import { useTheme } from "../ThemeProvider";
import { radius, space } from "../theme";
import type { DayPart, Item, Seg } from "./model";

/*
  The day as a rail: a vertical line through the day with a dot per item, times on the left, cards on the right.
  Layout comes from model.ts; this file only draws it, matching the approved prototype.
*/

// the time column is wider for 12-hour times ("10:30 PM")
const TIME_W = 40, RAIL_X = 53, BODY_X = 70;
/** the centre of an item's dot (and of its start time), from the top of its row */
const DOT_Y = 18;
const W12 = 24;
const shift = () => (isClock12() ? W12 : 0);

function useTypes() {
  const { c } = useTheme();
  const color = (t: TaskType) => (t === "focus" ? c.typeFocus : t === "routine" ? c.typeRoutine : c.typeLearning);
  const Icon = (t: TaskType) => (t === "focus" ? Target : t === "routine" ? Repeat : BookOpen);
  return { color, Icon };
}

function NowLine({ time, short }: { time: string; short?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={s.nowRow} accessible accessibilityLabel={`Now, ${time}`}>
      <View style={[s.nowTagWrap, { width: TIME_W + 6 + shift() }]}><View style={[s.nowTag, isClock12() && s.nowTag12, { backgroundColor: c.accent }]}><Text numberOfLines={1} maxFontSizeMultiplier={1} style={[s.nowTagTxt, isClock12() && s.nowTagTxt12, { color: c.onAccent }]}>{time}</Text></View></View>
      <View style={[s.nowBar, { backgroundColor: c.accentStrong }, short && { flexGrow: 0, flexShrink: 0, flexBasis: 22 }]}>
        <View style={[s.nowRing, { borderColor: c.accentStrong, backgroundColor: c.bg }]} />
      </View>
    </View>
  );
}

function Fixed({ it, compact }: { it: Extract<Item, { kind: "fixed" }>; compact?: boolean }) {
  const { c } = useTheme();
  const minutes = (it.end - it.start) / MIN;
  return (
    <View style={[s.fixed, { backgroundColor: c.surfaceSunk }]}>
      <Hatch color={mix(c.surfaceSunk, c.typeFixed, c.flat ? 0.25 : 0.18)} period={16} stripe={8} />
      <View><Lock size={15} color={c.ink2} strokeWidth={2} /></View>
      <Text style={[s.fixedTxt, { color: c.ink2 }]} numberOfLines={2}>
        <Text style={{ fontFamily: "PlusJakartaSans_700Bold" }}>{it.title}</Text> · {fmtRange(it.start, it.end)}{compact && !isClock12() ? ` · ${fmtDur(minutes)}` : ""}
      </Text>
    </View>
  );
}

function Reserve({ it }: { it: Extract<Item, { kind: "reserve" }> }) {
  const { c } = useTheme();
  return (
    <View style={[s.reserve, { borderColor: mix(c.mascot, c.line, 0.3) }]}>
      <Coffee size={15} color={c.mascot} strokeWidth={2} />
      <Text style={[s.fixedTxt, { color: c.ink2 }]}>Free time · {fmtDur(it.minutes)} kept open</Text>
    </View>
  );
}

function SessionCard({ it }: { it: Extract<Item, { kind: "session" }> }) {
  const { c } = useTheme();
  const { color, Icon } = useTypes();
  const T = Icon(it.task.type);
  const minutes = (it.end - it.start) / MIN;
  return (
    <View
      accessible accessibilityRole="button"
      accessibilityLabel={`${it.task.title}, ${fmtRange(it.start, it.end)}, ${it.task.type} session${it.done ? ", done" : it.live ? ", in progress" : ""}`}
      style={[s.card, { backgroundColor: c.surface, opacity: it.done ? 0.62 : 1 }, c.flat ? { borderWidth: 1, borderColor: c.line } : s.shadow, it.live && { borderWidth: 2, borderColor: c.primary }]}
    >
      <View style={[s.strip, { backgroundColor: color(it.task.type) }]} />
      <View style={s.titleRow}>
        {it.done && <Check size={14} color={c.ink3} strokeWidth={2.4} />}
        <Text style={[s.cardTitle, { color: it.done ? c.ink2 : c.ink }]} numberOfLines={1}>{it.task.title}</Text>
        <Tidying id={it.task.id} />
      </View>
      <View style={s.metaRow}>
        <T size={14} color={c.ink2} strokeWidth={2} />
        <Text style={[s.meta, { color: c.ink2 }]}>{fmtRange(it.start, it.end)}  ·  {fmtDur(minutes)}</Text>
      </View>
      {it.session.movedFrom != null && <Text numberOfLines={1} style={[s.moved, { color: c.ink3 }]}>{copy.strip.movedFrom(movedLabel(it.session.movedFrom, it.start))}</Text>}
    </View>
  );
}

/** Back-to-back sessions of one task as ONE card: the title once, then the sessions and the breaks between them. */
function GroupCard({ it, now }: { it: Extract<Item, { kind: "group" }>; now: number }) {
  const { c } = useTheme();
  const { color } = useTypes();
  const focus = it.sessions.reduce((a, x) => a + (x.end - x.start) / MIN, 0);
  const [sel, setSel] = useState<string | null>(null);
  const i = it.sessions.findIndex((x) => x.id === sel);
  return (
    <View accessibilityRole="none" accessibilityLabel={`${it.task.title}, ${it.sessions.length} sessions`}
      style={[s.group, { backgroundColor: c.surface, opacity: it.done ? 0.72 : 1 }, c.flat ? { borderWidth: 1, borderColor: c.line } : s.shadow]}>
      <View style={[s.strip, { backgroundColor: color(it.task.type) }]} />
      <View style={s.groupHead}>
        <Text style={[s.cardTitle, { color: c.ink, flexShrink: 1 }]} numberOfLines={1}>{it.task.title}</Text>
        <Tidying id={it.task.id} />
        <Text style={[s.groupMeta, { color: c.ink2 }]}>{fmtDur(focus)}</Text>
      </View>
      <Sessions list={it.sessions} now={now} sel={i >= 0 ? i : focusOf(it.sessions, now)} onSel={(k) => setSel(it.sessions[k].id)} />
    </View>
  );
}

function Dot({ it }: { it: Item }) {
  const { c } = useTheme();
  const { color } = useTypes();
  const dot = it.kind === "session" || it.kind === "group" ? color(it.task.type) : it.kind === "reserve" ? c.mascot : c.lineStrong;
  const filled = (it.kind === "session" || it.kind === "group") && it.done;
  const thin = it.kind === "fixed" || it.kind === "reserve";
  return (
    <View style={[s.dotOuter, { backgroundColor: c.bg, left: RAIL_X - 8 + shift() }]}>
      <View style={[s.dot, { borderColor: dot, borderWidth: thin ? 2 : 3, backgroundColor: filled ? dot : c.bg }]} />
    </View>
  );
}

function SegRow({ g, first, now, showNow }: { g: Seg; first: boolean; now: number; showNow: { pct: number; inside: boolean } | null }) {
  const { c } = useTheme();
  const it = g.item;
  // the now tag and ring would cover the start time and its dot: the card still shows the time
  const nowOnStart = !!showNow && Math.abs(showNow.pct * g.h - DOT_Y) < 18;
  return (
    <View style={[s.seg, { minHeight: g.h }, g.kind === "item" && !first && { marginTop: 6 }]}>
      {g.long && (
        <Svg width={2} height="100%" style={[s.longRail, { left: RAIL_X + shift() }]} pointerEvents="none">
          <Rect width={2} height="100%" fill={c.bg} />
          <Line x1={1} y1={0} x2={1} y2="100%" stroke={c.lineStrong} strokeWidth={2} strokeDasharray="3 4" />
        </Svg>
      )}
      {it && !nowOnStart && <Text numberOfLines={1} maxFontSizeMultiplier={1} style={[s.time, { color: c.ink2, width: TIME_W + shift() }]}>{fmtTime(it.start)}</Text>}
      {it && !nowOnStart && <Dot it={it} />}
      {g.hours.map((h) => <Text key={`h${h.at}`} style={[s.hour, { color: c.ink3, top: `${h.pct * 100}%`, width: TIME_W + shift() }]}>{fmtTime(h.at)}</Text>)}
      {g.hours.map((h) => <View key={`t${h.at}`} style={[s.tick, { backgroundColor: c.lineStrong, top: `${h.pct * 100}%`, left: RAIL_X - 4 + shift() }]} />)}
      <View style={[s.body, { marginLeft: BODY_X + shift() }, g.kind === "gap" && { justifyContent: "center" }]}>
        {it?.kind === "session" && <SessionCard it={it} />}
        {it?.kind === "group" && <GroupCard it={it} now={now} />}
        {it?.kind === "fixed" && <Fixed it={it} compact={g.long} />}
        {it?.kind === "reserve" && <Reserve it={it} />}
        {g.kind === "gap" && g.label && !showNow && <Text style={[s.gapLabel, { color: c.ink3 }]}>{g.label}</Text>}
      </View>
      {showNow && (
        <View pointerEvents="none" style={[s.nowAbs, { top: `${showNow.pct * 100}%` }]}>
          <NowLine time={fmtTime(now)} short={showNow.inside} />
        </View>
      )}
    </View>
  );
}

export function Timeline({ parts, now }: { parts: DayPart[]; now: number }) {
  const { c } = useTheme();
  if (!parts.length) return <Text style={[s.empty, { color: c.ink2 }]}>Nothing planned for this day.</Text>;
  return (
    <View>
      {parts.map((p) => {
        const n = p.now;
        return (
          <View key={p.part}>
            <View style={s.partHead}>
              <Text accessibilityRole="header" style={[s.partTxt, { color: c.ink2 }]}>{p.part}</Text>
              <View style={[s.partLine, { backgroundColor: c.line }]} />
            </View>
            <View style={s.rail}>
              {p.segs.length > 0 && <View style={[s.railLine, { backgroundColor: c.line, left: RAIL_X + shift() }]} />}
              {n === "before" && <View style={s.nowEdge}><NowLine time={fmtTime(now)} /></View>}
              {p.segs.map((g, i) => (
                <SegRow key={g.key} g={g} first={i === 0} now={now}
                  showNow={typeof n === "object" && n && n.index === i ? { pct: n.pct, inside: n.inside } : null} />
              ))}
              {n === "after" && <View style={s.nowEdge}><NowLine time={fmtTime(now)} /></View>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  partHead: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18, marginBottom: 8 },
  partTxt: { fontSize: 13, fontFamily: "PlusJakartaSans_700Bold" },
  partLine: { flex: 1, height: 1 },
  rail: { paddingTop: 2, paddingBottom: 6 },
  longRail: { position: "absolute", left: RAIL_X, top: 0, bottom: 0 },
  railLine: { position: "absolute", left: RAIL_X, top: 10, bottom: 10, width: 2, borderRadius: 1 },
  seg: { flexDirection: "row" },
  time: { position: "absolute", left: 0, top: DOT_Y - 8, width: TIME_W, textAlign: "right", fontSize: 12, lineHeight: 16, includeFontPadding: false, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  dotOuter: { position: "absolute", left: RAIL_X - 8, top: 9, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", zIndex: 1 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  hour: { position: "absolute", left: 0, width: TIME_W, textAlign: "right", marginTop: -7, fontSize: 10.5, lineHeight: 14, includeFontPadding: false, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  tick: { position: "absolute", left: RAIL_X - 4, width: 10, height: 2, marginTop: -1, borderRadius: 1, opacity: 0.7 },
  body: { flex: 1, marginLeft: BODY_X, justifyContent: "flex-start" },
  card: { flex: 1, minHeight: 56, borderRadius: radius.md, paddingVertical: 10, paddingLeft: 16, paddingRight: 12, overflow: "hidden" },
  shadow: { shadowColor: "#0E2A2E", shadowOpacity: 0.07, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  strip: { position: "absolute", left: 0, top: 8, bottom: 8, width: 4, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardTitle: { flexShrink: 1, fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_700Bold" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  moved: { marginTop: 3, fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  meta: { fontSize: 13, lineHeight: 18, fontFamily: "PlusJakartaSans_500Medium", fontVariant: ["tabular-nums"] },
  fixed: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.md, overflow: "hidden" },
  fixedTxt: { flexShrink: 1, fontSize: 13.5, lineHeight: 18, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  reserve: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1.5, borderStyle: "dashed" },
  group: { paddingTop: 12, paddingRight: 14, paddingBottom: 12, paddingLeft: 18, borderRadius: radius.md, overflow: "hidden" },
  groupHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 8 },
  groupMeta: { fontSize: 13, lineHeight: 18, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  gapLabel: { paddingVertical: 4, paddingHorizontal: 2, fontSize: 11.5, fontFamily: "PlusJakartaSans_600SemiBold" },
  nowAbs: { position: "absolute", left: 0, right: 0, marginTop: -10, zIndex: 2 },
  nowEdge: { marginVertical: 4, zIndex: 2 },
  nowRow: { flexDirection: "row", alignItems: "center", gap: 8, height: 20 },
  nowTagWrap: { width: TIME_W + 6, alignItems: "flex-end" },
  nowTag: { height: 20, borderRadius: 6, paddingHorizontal: 6, justifyContent: "center" },
  nowTag12: { paddingHorizontal: 5 },
  nowTagTxt12: { fontSize: 11, letterSpacing: -0.2 },
  nowTagTxt: { fontSize: 11.5, lineHeight: 15, includeFontPadding: false, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  nowBar: { flex: 1, height: 2, borderRadius: 2, justifyContent: "center" },
  nowRing: { position: "absolute", left: -6, width: 12, height: 12, borderRadius: 6, borderWidth: 3 },
  empty: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
});
