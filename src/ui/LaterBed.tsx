import { Pressable, StyleSheet, Text } from "react-native";
import { laterNight, type Booking } from "../engine/dayClash";
import type { Profile } from "../engine/types";
import { laterLabel } from "../state/questions";
import type { DialNote, Wanted } from "./dial/geometry";
import { feel } from "./feel";
import { useTheme } from "./ThemeProvider";

export interface Night { sleep: number; wake: number }
/** A later night, and the time that fits once it is there. */
export interface Later { night: Night; t: Wanted }

/** When only bedtime stopped a time: the later night that makes room for what was asked. `x` is the time being set. */
export function laterFor(p: Profile, all: Booking[], x: Booking, note: DialNote | null): Later | null {
  if (!note || !("want" in note) || !note.want || note.hit.id !== "sleep") return null;
  const night = laterNight(p, all, { ...x, s: note.want.start, e: note.want.end });
  return night && { night, t: note.want };
}

/** The button that moves bedtime. Nothing moves until it is tapped. */
export function LaterBed({ p, night, onPress }: { p: Profile; night: Night; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { feel("light"); onPress(); }} style={[s.btn, { borderColor: c.onAccentSoft }]}>
      <Text style={[s.txt, { color: c.onAccentSoft }]}>{laterLabel(p, night)}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  txt: { fontSize: 13.5, fontFamily: "PlusJakartaSans_700Bold" },
});
