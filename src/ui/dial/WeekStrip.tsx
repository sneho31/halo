import { Pressable, StyleSheet, Text, View } from "react-native";
import * as copy from "../../copy";
import { clashesOn, on, tailOn, type Booking, type Target } from "../../engine/dayClash";
import { fmtShort, isClock12, WD, WD_LONG } from "../../engine/time";
import { feel } from "../feel";
import { useTheme } from "../ThemeProvider";

/*
  The whole week under the dial: one straight 24-hour bar a day (straight bars are easier to compare than rings).
  The picked block stands out on every day it runs, overlaps are outlined, and tapping a day shows it on the dial.
*/

const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** The parts of a booking inside one day, as [start, length]: up to midnight, and what still runs from the day before. */
const runs = (b: Booking, t: Target): [number, number][] => {
  if (!b.wraps) return [[b.s, on(b, t) ? Math.min(b.e, 1440) - b.s : 0], [0, tailOn(b, t)]].filter(([, len]) => len > 0) as [number, number][];
  const s = b.s % 1440, len = ((b.e - s + 1440) % 1440) || 1440;
  return s + len <= 1440 ? [[s, len]] : [[s, 1440 - s], [0, s + len - 1440]];
};

export function WeekStrip({ all, keyOf, rest, offOn, day, selected, colorOf, onDay }: {
  all: Booking[];
  /** the date shown for each weekday (one-off times count only on theirs) */
  keyOf: (d: number) => string;
  rest: number[];
  /** the name of the whole day off on this weekday, if there is one */
  offOn: (d: number) => string | undefined;
  day: number;
  selected: string | null;
  colorOf: (b: Booking) => string;
  onDay: (d: number) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={s.wrap}>
      <Text style={[s.title, { color: c.ink2 }]}>{copy.you.wholeWeek}</Text>
      {ORDER.map((d) => {
        const t = { d, key: keyOf(d) }, bad = new Set(clashesOn(all, t).flatMap((x) => [x.a.id, x.b.id]));
        const now = d === day, off = offOn(d), isRest = rest.includes(d);
        return (
          <Pressable key={d} accessibilityRole="button" accessibilityLabel={WD_LONG[d] + (off ? `, ${off}` : isRest ? `, ${copy.you.restDay.toLowerCase()}` : "")} accessibilityState={{ selected: now }}
            onPress={() => { if (!now) { feel("light"); onDay(d); } }} style={[s.row, now && { backgroundColor: c.surfaceSunk }]}>
            <Text style={[s.day, { color: now ? c.ink : c.ink2 }]}>{WD[d].slice(0, 2)}</Text>
            <View style={[s.bar, { backgroundColor: c.surfaceSunk, borderColor: c.line }]}>
              {all.flatMap((b) => runs(b, t).map(([st, len], i) => (
                <View key={`${b.id}-${i}`} style={[s.seg, {
                  left: `${(st / 1440) * 100}%`, width: `${(len / 1440) * 100}%`, backgroundColor: colorOf(b),
                  opacity: selected && b.id !== selected ? 0.3 : 1,
                }, bad.has(b.id) && b.id !== "sleep" && { borderWidth: 2, borderColor: c.accent }]} />
              )))}
            </View>
            <Text style={[s.rest, { color: c.ink3 }]}>{off ? copy.you.dayOff : isRest ? copy.you.rest : ""}</Text>
          </Pressable>
        );
      })}
      <View style={s.scale}>
        {[0, 6, 12, 18, 24].map((h) => <Text key={h} style={[s.hour, { color: c.ink3 }]}>{isClock12() ? fmtShort(h * 60) : h}</Text>)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: 18 },
  title: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold", marginBottom: 6, marginLeft: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 30, paddingHorizontal: 4, borderRadius: 10 },
  day: { width: 22, fontSize: 12, fontFamily: "PlusJakartaSans_700Bold" },
  bar: { flex: 1, height: 14, borderRadius: 4, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth },
  seg: { position: "absolute", top: 0, bottom: 0, borderRadius: 3 },
  rest: { width: 28, fontSize: 11, fontFamily: "PlusJakartaSans_600SemiBold", textAlign: "right" },
  scale: { flexDirection: "row", justifyContent: "space-between", marginLeft: 36, marginRight: 42, marginTop: 2 },
  hour: { fontSize: 11, fontFamily: "PlusJakartaSans_600SemiBold" },
});
