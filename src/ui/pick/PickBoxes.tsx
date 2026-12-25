import { CalendarDays, Clock, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as copy from "../../copy";
import { fmtClock, fmtDayDate } from "../../engine/time";
import { useTheme } from "../ThemeProvider";
import { TOUCH } from "../theme";
import { PickDate } from "./PickDate";
import { PickTime } from "./PickTime";

function Box({ label, value, icon: Icon, onPress }: { label: string; value: string | null; icon: LucideIcon; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value ?? copy.pick.noDay}`} onPress={onPress} style={({ pressed }) => [s.box, { borderColor: c.lineStrong, backgroundColor: c.surface }, pressed && { opacity: 0.7 }]}>
      <Text numberOfLines={1} style={[s.txt, { color: value ? c.ink : c.ink3 }]}>{value ?? copy.pick.noDay}</Text>
      <Icon size={18} color={c.ink2} />
    </Pressable>
  );
}

/**
 * A day and a time, each in a box that opens its own picker: the calendar and the clock. `min` null: no time to pick
 * (a task without a deadline). `refuse`: why a time can't be, or null.
 */
export function PickBoxes({ day, min, now, dayLabel, timeLabel, refuse, onDay, onTime }: {
  day: number | null; min: number | null; now: number; dayLabel: string; timeLabel: string; refuse?: (min: number) => string | null;
  /** `min`: a time that was typed with the date */ onDay: (day: number, min?: number) => void; onTime: (min: number) => void;
}) {
  const { c } = useTheme();
  const [open, setOpen] = useState<"day" | "time" | null>(null);
  const close = () => setOpen(null);
  return (
    <View style={s.row}>
      <View style={{ flex: 1.15 }}>
        <Text style={[s.label, { color: c.ink2 }]}>{dayLabel}</Text>
        <Box label={dayLabel} value={day == null ? null : fmtDayDate(day)} icon={CalendarDays} onPress={() => setOpen("day")} />
      </View>
      {min != null && (
        <View style={{ flex: 1 }}>
          <Text style={[s.label, { color: c.ink2 }]}>{timeLabel}</Text>
          <Box label={timeLabel} value={fmtClock(min)} icon={Clock} onPress={() => setOpen("time")} />
        </View>
      )}
      {open === "day" && <PickDate title={dayLabel} value={day} now={now} onPick={onDay} onClose={close} />}
      {open === "time" && min != null && <PickTime title={timeLabel} value={min} refuse={refuse} onPick={onTime} onClose={close} />}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  label: { marginTop: 14, marginBottom: 6, fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
  box: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, paddingLeft: 14, paddingRight: 12, borderRadius: 14, borderWidth: 1.5 },
  txt: { flexShrink: 1, fontSize: 16, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
});
