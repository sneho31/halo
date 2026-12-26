import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import * as copy from "../../copy";
import { fmtDayDate, MONTHS_LONG, startOfDay, WD } from "../../engine/time";
import { feel } from "../feel";
import { readDate } from "../task/typed";
import { useTheme } from "../ThemeProvider";
import { TOUCH } from "../theme";
import { typingColors } from "../typing";
import { monthGrid, monthOf } from "./face";
import { NO_OUTLINE, Popup } from "./Popup";

/** A calendar to pick a day from today on. It can be typed too, in any way a sentence can say it; a time typed with it ("28 dec 5pm") comes along. */
export function PickDate({ title, value, now, onPick, onClose }: { title: string; value: number | null; now: number; onPick: (day: number, min?: number) => void; onClose: () => void }) {
  const { c } = useTheme();
  const today = startOfDay(now);
  const [day, setDay] = useState<number | null>(value != null && value >= today ? startOfDay(value) : null);
  const [month, setMonth] = useState(() => monthOf(day ?? today));
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const ok = () => {
    if (typing && text.trim()) {
      const got = readDate(text, now);
      if (got === null || got === "past") { feel("light"); setProblem(got ? copy.taskPage.datePast : copy.taskPage.dateUnknown); return; }
      onPick(got.day, got.min); onClose(); return;
    }
    if (day == null) { feel("light"); return; }
    onPick(day); onClose();
  };
  const turn = (by: number) => { feel("light"); setMonth(monthOf(month, by)); };
  const m = new Date(month), first = month <= monthOf(today);
  const arrow = (by: 1 | -1, off: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={by < 0 ? copy.pick.prevMonth : copy.pick.nextMonth} disabled={off} onPress={() => turn(by)} style={[s.arrow, off && { opacity: 0.3 }]}>
      {by < 0 ? <ChevronLeft size={21} color={c.ink2} /> : <ChevronRight size={21} color={c.ink2} />}
    </Pressable>
  );
  return (
    <Popup title={title} typing={typing} toolIcon={CalendarDays} typeLabel={copy.pick.typeDate} toolLabel={copy.pick.showCalendar} onTyping={(on) => { setTyping(on); setProblem(null); setText(""); }}
      problem={problem} ready={typing ? !!text.trim() || day != null : day != null} onOk={ok} onClose={onClose}>
      <Text style={[s.big, { color: day == null ? c.ink3 : c.ink }]}>{day == null ? copy.pick.noDay : fmtDayDate(day)}</Text>
      {typing ? (
        <TextInput autoFocus value={text} onChangeText={(t) => { setText(t); setProblem(null); }} onSubmitEditing={ok} autoCorrect={false} returnKeyType="done"
          placeholder={copy.taskPage.dateExample} placeholderTextColor={c.ink3} accessibilityLabel={title} {...typingColors(c)}
          style={[s.type, { color: c.ink, borderColor: c.primary }, NO_OUTLINE]} />
      ) : (
        <>
          <View style={s.nav}>
            {arrow(-1, first)}
            <Text accessibilityLiveRegion="polite" style={[s.month, { color: c.ink }]}>{`${MONTHS_LONG[m.getMonth()]} ${m.getFullYear()}`}</Text>
            {arrow(1, false)}
          </View>
          <View style={s.week}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <Text key={d} maxFontSizeMultiplier={1.2} style={[s.wd, { color: c.ink3 }]}>{WD[d].slice(0, 2)}</Text>)}</View>
          {/* always six rows high, so the buttons stay where they are from month to month */}
          <View style={s.grid}>
            {monthGrid(month).map((week, i) => (
              <View key={i} style={s.week}>
                {week.map((d, j) => {
                  if (d == null) return <View key={j} style={s.cell} />;
                  const on = d === day, over = d < today;
                  return (
                    <Pressable key={j} accessibilityRole="button" accessibilityLabel={fmtDayDate(d)} accessibilityState={{ selected: on, disabled: over }} disabled={over} onPress={() => { feel("light"); setDay(d); }} style={s.cell}>
                      <View style={[s.day, d === today && { borderWidth: 1.5, borderColor: c.primary }, on && { backgroundColor: c.primary }]}>
                        <Text maxFontSizeMultiplier={1.2} style={[s.num, { color: on ? c.onPrimary : over ? c.ink3 : c.ink, opacity: over ? 0.5 : 1 }]}>{new Date(d).getDate()}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </>
      )}
    </Popup>
  );
}

const ROW = 42;
const s = StyleSheet.create({
  big: { marginTop: 2, paddingHorizontal: 4, fontSize: 28, lineHeight: 36, fontFamily: "PlusJakartaSans_800ExtraBold", fontVariant: ["tabular-nums"] },
  type: { minHeight: TOUCH + 4, marginTop: 14, marginBottom: 6, paddingHorizontal: 14, borderRadius: 14, borderWidth: 2, fontSize: 18, fontFamily: "PlusJakartaSans_700Bold" },
  nav: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  arrow: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  month: { flex: 1, textAlign: "center", fontSize: 16, fontFamily: "PlusJakartaSans_700Bold" },
  week: { flexDirection: "row" },
  wd: { flex: 1, textAlign: "center", paddingBottom: 4, fontSize: 12.5, fontFamily: "PlusJakartaSans_700Bold" },
  grid: { minHeight: ROW * 6 },
  cell: { flex: 1, height: ROW, alignItems: "center", justifyContent: "center" },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  num: { fontSize: 15, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"], includeFontPadding: false },
});
