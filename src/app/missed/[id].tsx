import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import * as copy from "../../copy";
import { missedFor, usePlan } from "../../state/store";
import { MissedCard } from "../../ui/MissedCard";
import { Sheet } from "../../ui/Sheet";

/** "Did you do these sessions?": after a new due date or length, about the task's unmarked sessions from earlier today. */
export default function MissedSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // as they were when it opened: answering changes them while the sheet is still closing
  const [list] = useState(() => missedFor(usePlan.getState(), id));
  const [title] = useState(() => usePlan.getState().tasks.find((t) => t.id === id)?.title ?? "");
  const [picking, setPicking] = useState(false);
  const answer = (did: string[]) => {
    const fits = usePlan.getState().answerMissed(id, list.map((x) => x.id), did);
    router.back();
    if (!fits) setTimeout(() => router.push({ pathname: "/fit/[id]", params: { id } }), 350);
  };
  return (
    <Sheet title={picking ? copy.missed.which : copy.missed.title(list.length)}>
      <MissedCard title={title} list={list} picking={picking} onPick={() => setPicking(true)} onAnswer={answer} />
    </Sheet>
  );
}
