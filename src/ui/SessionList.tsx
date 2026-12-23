import { Pin } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fmtDur, fmtRange, fmtTime, isClock12, MIN, relSessionLower } from "../engine/time";
import type { Session } from "../engine/types";
import * as copy from "../copy";
import { feel } from "./feel";
import { status } from "./sessionStatus";
import { useTheme } from "./ThemeProvider";
import { TOUCH } from "./theme";

/* Back-to-back sessions as a list (the agenda), with the breaks between them. Tapping one opens its reason and actions. */

interface Props { list: Session[]; all?: Session[]; now: number; sel: number; onSel: (i: number) => void }

const a11y = (s: Session, i: number, n: number, now: number) => `Session ${i + 1} of ${n}, ${fmtRange(s.start, s.end)}, ${status(s, now).text}${s.pinned ? ", pinned" : ""}`;

export function Sessions({ list, all = list, now, sel, onSel }: Props) {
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
            {/* a short break between sessions needs no label: the line just carries on */}
            {gap >= 30 && (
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

const X8 = "PlusJakartaSans_800ExtraBold", B = "PlusJakartaSans_700Bold", S6 = "PlusJakartaSans_600SemiBold";
const s = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 12 },
  breakRow: { flexDirection: "row", alignItems: "center", gap: 6, height: 26 }, breakTxt: { fontSize: 12, lineHeight: 16, fontFamily: S6 },
  dashed: { width: 0, borderLeftWidth: 2, borderStyle: "dashed" }, itemTime: { flexShrink: 0, fontSize: 15, lineHeight: 21, fontFamily: X8, fontVariant: ["tabular-nums"] },
  railCell: { width: 16, flexShrink: 0, alignSelf: "stretch", alignItems: "center", justifyContent: "center" }, rail: { position: "absolute", width: 2, height: "50%" },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3 }, itemDur: { fontSize: 13.5, lineHeight: 19, fontFamily: B }, itemState: { flex: 1, textAlign: "right", fontSize: 13.5, lineHeight: 19, fontFamily: S6 },
});
