import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as copy from "../../copy";
import { keyOf, pendingEvents } from "../../calendar/rules";
import type { CalEvent, Choice } from "../../calendar/types";
import { Halo } from "../../mascot/Halo";
import { usePlan } from "../../state/store";
import { Button } from "../../ui/Button";
import { askLine, ChoiceCards, EventCard } from "../../ui/calendar/parts";
import { Sheet } from "../../ui/Sheet";
import { useTheme } from "../../ui/ThemeProvider";

/**
 * "Can I plan here?": the calendar events HALO can't judge alone, one at a time. The answers are applied together
 * when the sheet closes (Done, the close button or a swipe down), so the plan changes once.
 */
export default function Ask() {
  const { c } = useTheme();
  // the queue is fixed when the sheet opens, so answering one doesn't reshuffle the rest
  const [queue] = useState<CalEvent[]>(() => { const s = usePlan.getState(); return pendingEvents(s.calEvents, s.cal, s.calChoices, s.calLater, s.now); });
  const [i, setI] = useState(0);
  const answers = useRef<Record<string, Choice>>({});
  const later = useRef<string[]>([]);
  const [pick, setPick] = useState<Choice | undefined>();
  const applied = useRef(false);

  const apply = () => {
    if (applied.current) return;
    applied.current = true;
    usePlan.getState().calAnswer(answers.current, later.current);
  };
  // closing in any way keeps what was answered
  useEffect(() => () => apply(), []);

  const e = queue[i];
  const last = i >= queue.length - 1;
  const close = () => { apply(); router.back(); };
  const advance = () => { if (last) close(); else { setI(i + 1); setPick(answers.current[keyOf(queue[i + 1])]); } };

  if (!e) {
    return (
      <Sheet title={copy.calendar.askTitle} onClose={close} foot={<Button size="lg" kind="tonal" onPress={close}>{copy.calendar.done}</Button>}>
        <View style={s.empty}><Halo state="happy" size={64} /><Text style={[s.lineTxt, { color: c.ink }]}>{copy.calendar.allChecked}</Text></View>
      </Sheet>
    );
  }
  return (
    <Sheet title={copy.calendar.askTitle} onClose={close}
      right={queue.length > 1 ? <Text style={[s.count, { color: c.ink3 }]}>{copy.calendar.of(i + 1, queue.length)}</Text> : undefined}
      foot={<View style={s.split}>
        <Button kind="ghost" onPress={() => {
          const { [keyOf(e)]: _, ...rest } = answers.current;
          answers.current = rest;
          later.current = [...later.current, keyOf(e)];
          advance();
        }}>{copy.calendar.later}</Button>
        <Button disabled={!pick} onPress={advance}>{last ? copy.calendar.done : copy.calendar.next}</Button>
      </View>}>
      <View style={s.halo}>
        <Halo state="explaining" size={36} />
        <Text accessibilityLiveRegion="polite" style={[s.line, { color: c.ink }]}>{askLine(e)}</Text>
      </View>
      <EventCard e={e} />
      <ChoiceCards e={e} value={pick} onChange={(v) => { answers.current = { ...answers.current, [keyOf(e)]: v }; setPick(v); }} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  count: { fontSize: 13, fontFamily: "PlusJakartaSans_600SemiBold", fontVariant: ["tabular-nums"], marginRight: 4 },
  halo: { flexDirection: "row", alignItems: "center", gap: 10 },
  line: { flex: 1, fontSize: 15, lineHeight: 21, fontFamily: "PlusJakartaSans_600SemiBold" },
  empty: { alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 16 },
  lineTxt: { fontSize: 15, lineHeight: 21, textAlign: "center", fontFamily: "PlusJakartaSans_600SemiBold" },
  split: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
});
