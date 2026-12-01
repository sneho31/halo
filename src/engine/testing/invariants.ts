/*
  The promises every plan must keep, whatever the input. Used by the planner tests and the property tests.
  Returns the list of broken promises (empty = all kept).
*/
import { awakeOf, blocksOn, dayCapacity, isActive } from "../planner";
import { addDays, dayKey, dayOf, MIN } from "../time";
import type { PlanInput, Session } from "../types";

export function problems(input: PlanInput, sessions: Session[]): string[] {
  const act = sessions.filter(isActive);
  const bad: string[] = [];
  const sorted = [...act].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) if (sorted[i].start < sorted[i - 1].end) bad.push("overlap");
  const load = new Map<string, number>();
  for (const s of act) {
    const t = input.tasks.find((x) => x.id === s.taskId);
    if (!t) { bad.push("session without a task"); continue; }
    const day = dayOf(s.start, input.profile);
    const [a0, a1] = awakeOf(day, input.profile);
    if (s.start < a0 || s.end > a1) bad.push("outside awake hours");
    if (s.end > t.deadline) bad.push("after deadline");
    if (s.start < input.now) bad.push("in the past");
    if (s.end - s.start < 15 * MIN) bad.push("shorter than 15 min");
    for (const b of [...blocksOn(day, input.profile, input.commitments), ...blocksOn(addDays(day, 1), input.profile, input.commitments)])
      if (s.start < b.end && b.start < s.end) bad.push(`over ${b.title}`);
    load.set(dayKey(day), (load.get(dayKey(day)) ?? 0) + (s.end - s.start) / MIN);
  }
  for (const [k, v] of load) {
    const cap = dayCapacity(new Date(k + "T12:00").getTime(), input).capacity;
    if (v > cap + 0.1) bad.push(`day ${k} over its limit`);
  }
  return [...new Set(bad)];
}
