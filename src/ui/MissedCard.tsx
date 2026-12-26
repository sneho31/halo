import { Check } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as copy from "../copy";
import { fmtRange, whole } from "../engine/time";
import type { Session } from "../engine/types";
import { quote } from "../state/voice";
import { Button } from "./Button";
import { feel } from "./feel";
import { Fold } from "./Fold";
import { useTheme } from "./ThemeProvider";
import { radius, TOUCH } from "./theme";

const when = (x: Session) => whole(fmtRange(x.start, x.end));

/**
 * Sessions from earlier today that nobody marked, asked about after a new due date or length. All, none, or `picking`:
 * a list to tick. onAnswer gets the ones that were done.
 */
export function MissedCard({ title, list, picking, onPick, onAnswer }: { title: string; list: Session[]; picking: boolean; onPick: () => void; onAnswer: (did: string[]) => void }) {
  const { c } = useTheme();
  const [did, setDid] = useState<string[]>([]);
  const n = list.length;
  if (picking) return (
    <View style={s.wrap}>
      <Text style={[s.body, { color: c.ink2 }]}>{copy.missed.whichBody}</Text>
      <View style={{ gap: 8 }}>
        {list.map((x) => {
          const on = did.includes(x.id);
          return (
            <Pressable key={x.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => { feel("light"); setDid(on ? did.filter((k) => k !== x.id) : [...did, x.id]); }}
              style={[s.row, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primarySoft : c.surface }]}>
              <View style={[s.box, { borderColor: on ? c.primary : c.lineStrong, backgroundColor: on ? c.primary : "transparent" }]}>{on && <Check size={14} color={c.onPrimary} strokeWidth={3} />}</View>
              <Text style={[s.time, { color: c.ink }]}>{when(x)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button size="lg" onPress={() => onAnswer(did)}>{copy.missed.save}</Button>
    </View>
  );
  return (
    <View style={s.wrap}>
      <View>
        <Text style={[s.body, { color: c.ink2 }]}>{copy.missed.body(quote(title), n)}</Text>
        <Fold show={copy.missed.show(n)}>
          <View style={[s.list, { backgroundColor: c.surface, borderColor: c.line }]}>
            {list.map((x) => <Text key={x.id} style={[s.time, { color: c.ink }]}>{when(x)}</Text>)}
          </View>
        </Fold>
      </View>
      <View style={{ gap: 8 }}>
        <Button size="lg" onPress={() => onAnswer([])}>{copy.missed.move(n)}</Button>
        <Button size="lg" kind="outline" onPress={() => onAnswer(list.map((x) => x.id))}>{copy.missed.did(n)}</Button>
        {n > 1 && <Button kind="ghost" onPress={() => { feel("light"); onPick(); }}>{copy.missed.some}</Button>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 14, paddingBottom: 12 },
  body: { fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium" },
  list: { gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.md, borderWidth: 1 },
  time: { fontSize: 15, lineHeight: 20, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1.5 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
