import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import * as copy from "../../copy";
import { addDays, mondayOf } from "../../engine/time";
import type { Task } from "../../engine/types";
import { Halo } from "../../mascot/Halo";
import { usePlan } from "../../state/store";
import { SectionTitle } from "../../ui/kit";
import { ReminderCard } from "../../ui/ReminderCard";
import { TallPage } from "../../ui/TallPage";
import { TaskCard } from "../../ui/TaskCard";
import { useTheme } from "../../ui/ThemeProvider";
import { space } from "../../ui/theme";
import { withClock } from "../../ui/withClock";

/** Every task, grouped by when it's due. Tapping one opens its page, its circle finishes it. */
function Tasks() {
  const { c } = useTheme();
  const { now, tasks, sessions, mine } = usePlan(useShallow((s) => ({ now: s.now, tasks: s.tasks, sessions: s.sessions, mine: s.mine })));
  const nextMonday = addDays(mondayOf(now), 7);
  const open = tasks.filter((t) => !t.done).sort((a, b) => a.deadline - b.deadline);
  const done = tasks.filter((t) => t.done);
  const group = (title: string, list: Task[]) => list.length > 0 && (
    <View style={s.group}>
      <SectionTitle>{title}</SectionTitle>
      {list.map((t) => (
        <TaskCard key={t.id} task={t} sessions={sessions} now={now} onPress={() => router.push({ pathname: "/task/[id]", params: { id: t.id } })}
          onDone={(d) => usePlan.getState().finishTask(t.id, d)} />
      ))}
    </View>
  );
  return (
    <TallPage tab gap={space[4]} title={copy.tabs.tasks} sub={copy.taskPage.counts(open.length, done.length)}>
      {tasks.length === 0 && mine.length === 0 && (
        <View style={s.empty}>
          <Halo state="hello" size={80} />
          <Text style={[s.emptyTxt, { color: c.ink2 }]}>{copy.taskPage.none}</Text>
        </View>
      )}
      {group(copy.taskPage.thisWeek, open.filter((t) => !t.open && t.deadline < nextMonday))}
      {group(copy.taskPage.later, open.filter((t) => !t.open && t.deadline >= nextMonday))}
      {group(copy.taskPage.noDeadline, open.filter((t) => t.open))}
      {mine.length > 0 && (
        <View style={s.group}>
          <SectionTitle>{copy.mine.section}</SectionTitle>
          {mine.map((r) => <ReminderCard key={r.id} r={r} now={now} />)}
        </View>
      )}
      {group(copy.taskPage.done, done)}
    </TallPage>
  );
}

const s = StyleSheet.create({
  group: { gap: 12 },
  empty: { alignItems: "center", gap: 14, paddingVertical: 32, paddingHorizontal: 12 },
  emptyTxt: { textAlign: "center", fontSize: 15, lineHeight: 22, fontFamily: "PlusJakartaSans_500Medium" },
});

export default withClock(Tasks);
