/* The steps of the first run, and the rules for moving between them. Pure, so they are easy to test. */
import { MAX_SLEEP, MIN_SLEEP } from "../engine/dayClash";

export const STEPS = ["hello", "restore", "task", "preview", "q1", "q2", "q3", "reminders", "backup", "done"] as const;
export type Step = (typeof STEPS)[number];

/** Where to start: the saved step; someone who already has tasks skips the first run. */
export function startStep(saved: string | undefined, hasTasks: boolean): Step {
  const step = STEPS.find((s) => s === saved);
  if (!step) return hasTasks ? "done" : "hello";
  return step === "preview" && !hasTasks ? "task" : step;   // the task it previewed is gone
}

/**
 * The phone's back button. Null = leave the app. A task that is already planned is never asked for again, and after a
 * restore (`backedUp`) there are no questions to go back to.
 */
export function previousStep(step: Step, hasTasks: boolean, backedUp = false): Step | null {
  if (step === "task") return "hello";
  if (step === "restore") return hasTasks ? "backup" : "hello";   // with a plan already, it came from the backup question
  if (step === "backup") return "reminders";
  if (step === "q1") return hasTasks ? "preview" : "task";
  if (step === "q2") return "q1";
  if (step === "q3") return "q2";
  if (step === "reminders") return hasTasks && !backedUp ? "q3" : null;
  return null;
}

const DAY = 1440;

/** The nearest bedtime or wake-up to v that leaves a night of 3 to 14 hours. */
export function fixSleep(now: { sleep: number; wake: number }, which: "sleep" | "wake", v: number): number {
  const ok = (t: number) => {
    const len = (((which === "sleep" ? now.wake - t : t - now.sleep) % DAY) + DAY) % DAY;
    return len >= MIN_SLEEP && len <= MAX_SLEEP;
  };
  for (let off = 0; off <= DAY / 2; off += 15) for (const t of [v + off, v - off]) {
    const m = ((t % DAY) + DAY) % DAY;
    if (ok(m)) return m;
  }
  return now[which];
}
