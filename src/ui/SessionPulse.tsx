import { Pin } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { fmtDur, fmtRange, fmtTime, isClock12, MIN, relSessionLower } from "../engine/time";
import type { Session } from "../engine/types";
import { usePlan } from "../state/store";
import * as copy from "../copy";
import { feel } from "./feel";
import { layout, shortRange, status, type Kind } from "./pulse";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

/*
  Back-to-back sessions, read out and drawn. Pulse: every tick is a few minutes, tall while you work, short in the
  breaks (the time scrubber's language). Agenda: the same as a list, with the breaks between. It takes over when text is set very large,
  and can be chosen in the demo tools.
*/
const AnimatedPath = Animated.createAnimatedComponent(Path);
const MID = 26, H = 52;

interface Props { list: Session[]; all?: Session[]; now: number; sel: number; onSel: (i: number) => void }

const a11y = (s: Session, i: number, n: number, now: number) => `Session ${i + 1} of ${n}, ${fmtRange(s.start, s.end)}, ${status(s, now).text}${s.pinned ? ", pinned" : ""}`;

function Pulse({ list, all = list, now, sel, onSel }: Props) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const l = layout(list, now, w || 1, isClock12() ? 52 : 34);
  const color: Record<Kind, string> = { done: c.chartDone, now: c.accentStrong, plan: c.chartPlan, gap: c.lineStrong };
  const thick = Math.min(2.4, l.gap * 0.5);
  const line = (x: number, h: number) => `M${x.toFixed(1)} ${(MID - h / 2).toFixed(1)}v${h.toFixed(1)}`;

  // the chosen session grows a little
  const grow = useSharedValue(1);
  useEffect(() => { grow.value = 0; grow.value = withTiming(1, { duration: 200, reduceMotion: ReduceMotion.System }); }, [sel, grow]);
  const pick = (k: Kind) => l.ticks.filter((t) => t.i === sel && t.kind === k).map((t) => [t.x, t.h]);
  const chosen = { done: pick("done"), now: pick("now"), plan: pick("plan") };

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ marginTop: 14 }}>
      <View style={{ height: H }}>
        {w > 0 && (
          <Svg width={w} height={H} style={StyleSheet.absoluteFill}>
            {(["gap", "plan", "done", "now"] as Kind[]).map((k) => (
              <Path key={k} d={l.ticks.filter((t) => t.kind === k && t.i !== sel).map((t) => line(t.x, t.h)).join("") || "M0 0"} stroke={color[k]} strokeOpacity={k === "gap" ? 0.6 : 1} strokeWidth={k === "gap" ? thick * 0.9 : thick} strokeLinecap="round" />
            ))}
            {(["plan", "done", "now"] as const).map((k) => <Grown key={k} pts={chosen[k]} grow={grow} color={color[k]} thick={thick} />)}
            {l.breaks.map((x) => <Path key={x} d={`M${x - 5} ${MID}h0M${x} ${MID}h0M${x + 5} ${MID}h0`} stroke={c.ink3} strokeWidth={2.5} strokeLinecap="round" />)}
            {l.nowX != null && <Path d={line(l.nowX, H - 4)} stroke={c.accentStrong} strokeWidth={3} strokeLinecap="round" />}
          </Svg>
        )}
        {w > 0 && l.hits.map((h, i) => (
          <Pressable key={list[i].id} accessibilityRole="button" accessibilityState={{ selected: i === sel }} accessibilityLabel={a11y(list[i], all.indexOf(list[i]), all.length, now)}
            onPress={() => { feel("light"); onSel(i); }} style={{ position: "absolute", top: 0, height: H, left: h.x, width: h.w }} />
        ))}
      </View>
      <View style={{ height: 16 }}>
        {w > 0 && l.labels.map((b) => <Text key={b.at} maxFontSizeMultiplier={1} numberOfLines={1} style={[s.label, { left: b.x - 30, color: c.ink3 }]}>{fmtTime(b.at)}</Text>)}
      </View>
    </View>
  );
}

function Grown({ pts, grow, color, thick }: { pts: number[][]; grow: { value: number }; color: string; thick: number }) {
  const props = useAnimatedProps(() => {
    let d = "M0 0";
    for (const [x, h] of pts) { const t = h + 8 * grow.value; d += `M${x.toFixed(1)} ${(MID - t / 2).toFixed(1)}v${t.toFixed(1)}`; }
    return { d };
  });
  return <AnimatedPath animatedProps={props} stroke={color} strokeWidth={thick} strokeLinecap="round" />;
}

function Agenda({ list, all = list, now, sel, onSel }: Props) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const timeW = isClock12() ? 70 : 46;
  const rail = (top: boolean, bottom: boolean, dashed?: boolean) => (
    <>
      {top && <View style={[s.rail, { top: 0 }, dashed ? [s.dashed, { borderColor: c.lineStrong }] : { backgroundColor: c.line }]} />}
      {bottom && <View style={[s.rail, { bottom: 0 }, dashed ? [s.dashed, { borderColor: c.lineStrong }] : { backgroundColor: c.line }]} />}
    </>
  );
  return (
    <View style={{ marginTop: 6 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {list.map((x, i) => {
        const st = status(x, now);
        const dot = st.tone === "now" ? c.accentStrong : c.chartDone;
        const next = list[i + 1];
        const gap = next ? (next.start - x.end) / MIN : 0;
        return (
          <View key={x.id}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: i === sel }} accessibilityLabel={a11y(x, all.indexOf(x), all.length, now)}
              onPress={() => { feel("light"); onSel(i); }} style={[s.item, i === sel && { backgroundColor: c.surfaceSunk }]}>
              <Text numberOfLines={1} style={[s.itemTime, { width: timeW, color: st.tone === "now" ? c.accentStrong : st.tone === "done" ? c.ink3 : c.ink }]}>{fmtTime(x.start)}</Text>
              <View style={s.railCell}>
                {rail(i > 0, !!next)}
                <View style={[s.dot, { borderColor: dot, backgroundColor: st.tone === "plan" ? c.surface : dot }]} />
              </View>
              {(w >= 230 || !isClock12()) && <Text numberOfLines={1} style={[s.itemDur, { color: st.tone === "done" ? c.ink3 : c.ink }]}>{fmtDur((x.end - x.start) / MIN)}</Text>}
              {x.pinned && <Pin size={13} color={c.ink3} />}
              <Text numberOfLines={1} style={[s.itemState, { color: c.ink2 }]}>{st.text}</Text>
            </Pressable>
            {gap >= 5 && (
              <View accessible accessibilityLabel={(gap <= 30 ? copy.strip.brk : copy.strip.free)(fmtDur(gap))} style={s.breakRow}>
                <View style={{ width: timeW }} />
                <View style={s.railCell}>{rail(true, true, true)}</View>
                <Text style={[s.breakTxt, { color: c.ink3 }]}>{(gap <= 30 ? copy.strip.brk : copy.strip.free)(fmtDur(gap))}</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** "Tue 21:00", or "yesterday 21:00": where a carried-forward session's work was first planned. */
export const movedLabel = (from: number, now: number) => `${relSessionLower(from, now)} ${fmtTime(from)}`;

/** The chosen session in words, then all of them as a Pulse (or an Agenda). */
export function Sessions(props: Props) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const chosen = usePlan((st) => st.prefs.strip);
  const [w, setW] = useState(0);
  const { list, all = list, now, sel } = props;
  if (chosen === "agenda" || fontScale > 1.3) return <Agenda {...props} />;
  const x = list[Math.min(sel, list.length - 1)];
  const st = status(x, now);
  // a 12-hour range on a narrow card leaves no room beside it: the pill moves down to the second line
  const tight = w > 0 && w < 250 && isClock12();
  const pill = (
    <View style={[s.pill, { backgroundColor: st.tone === "now" ? c.accentSoft : c.primarySoft }]}>
      <Text style={[s.pillTxt, { color: st.tone === "now" ? c.onAccentSoft : c.onPrimarySoft }]}>{st.text}</Text>
    </View>
  );
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <View accessibilityLiveRegion="polite" style={s.read}>
        <Text style={[s.big, { color: c.ink }]}>{shortRange(x.start, x.end)}</Text>
        {!tight && pill}
      </View>
      <View style={s.subRow}>
        <Text numberOfLines={1} style={[s.sub, { color: c.ink2 }]}>{tight ? "" : "Session "}{all.indexOf(x) + 1} of {all.length} · {fmtDur((x.end - x.start) / MIN)}{x.movedFrom != null && !tight ? ` · ${copy.strip.movedFrom(movedLabel(x.movedFrom, now))}` : ""}</Text>
        {x.pinned && <Pin size={13} color={c.ink2} />}
        {tight && <View style={{ flex: 1, alignItems: "flex-end" }}>{pill}</View>}
      </View>
      <Pulse {...props} />
    </View>
  );
}

const X8 = "PlusJakartaSans_800ExtraBold", B = "PlusJakartaSans_700Bold", S6 = "PlusJakartaSans_600SemiBold";
const s = StyleSheet.create({
  read: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 8, rowGap: 4 },
  big: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontFamily: X8, fontVariant: ["tabular-nums"] },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full }, pillTxt: { fontSize: 12.5, lineHeight: 17, fontFamily: B, fontVariant: ["tabular-nums"] },
  subRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 1 }, sub: { fontSize: 13, lineHeight: 18, fontFamily: S6 },
  label: { position: "absolute", width: 60, textAlign: "center", fontSize: 11, lineHeight: 15, fontFamily: S6, fontVariant: ["tabular-nums"] },
  item: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 12 },
  breakRow: { flexDirection: "row", alignItems: "center", gap: 6, height: 26 }, breakTxt: { fontSize: 12, lineHeight: 16, fontFamily: S6 },
  dashed: { width: 0, borderLeftWidth: 2, borderStyle: "dashed" }, itemTime: { flexShrink: 0, fontSize: 14.5, lineHeight: 20, fontFamily: X8, fontVariant: ["tabular-nums"] },
  railCell: { width: 16, flexShrink: 0, alignSelf: "stretch", alignItems: "center", justifyContent: "center" }, rail: { position: "absolute", width: 2, height: "50%" },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3 }, itemDur: { fontSize: 14, lineHeight: 20, fontFamily: B }, itemState: { flex: 1, textAlign: "right", fontSize: 13, lineHeight: 18, fontFamily: S6 },
});
