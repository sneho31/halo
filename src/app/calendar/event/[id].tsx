import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text } from "react-native";
import * as copy from "../../../copy";
import { keyOf } from "../../../calendar/rules";
import { usePlan } from "../../../state/store";
import { Button } from "../../../ui/Button";
import { choiceOf, ChoiceCards, EventCard } from "../../../ui/calendar/parts";
import { Sheet } from "../../../ui/Sheet";
import { useTheme } from "../../../ui/ThemeProvider";

/** One event from the calendar (tapped in the timeline): change whether HALO keeps it free. */
export default function CalendarEvent() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const e = usePlan((s) => s.calEvents.find((x) => x.id === id));
  const choices = usePlan((s) => s.calChoices);
  return (
    <Sheet title={copy.calendar.eventTitle} foot={<Button size="lg" onPress={() => router.back()}>{copy.calendar.done}</Button>}>
      {e ? (
        <>
          <EventCard e={e} />
          <ChoiceCards e={e} value={choiceOf(e, choices)}
            onChange={(v) => { if (v !== choiceOf(e, choices)) usePlan.getState().calAnswer({ [keyOf(e)]: v }, []); }} />
          <Text style={[s.note, { color: c.ink2 }]}>{copy.calendar.editInGoogle}</Text>
        </>
      ) : <Text style={[s.note, { color: c.ink2 }]}>{copy.calendar.eventGone}</Text>}
    </Sheet>
  );
}

const s = StyleSheet.create({
  note: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_500Medium" },
});
