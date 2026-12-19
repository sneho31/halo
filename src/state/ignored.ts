/*
  The ignored-reminder rule (task 4.12, Blueprint S5 step 6, UX principle R6). When three session reminders in a row
  go by without the session being started or marked, the reminders aren't helping: HALO offers to change them
  (earlier, fewer, or off). Never blame, and never more than once every two weeks. Pure, so it is easy to test.
*/
import type { Session } from "../engine/types";

export const IGNORED_LIMIT = 3;
export const ASK_AGAIN_DAYS = 14;

/**
 * Update the run of ignored reminders with the sessions that ended since the last look, oldest first.
 * Started, done or part done: the reminder (or something) worked, the run starts again. Still planned or moved
 * after its time: ignored.
 */
export function ignoredRun(sessions: Session[], since: number, now: number, run: number): number {
  const ended = sessions.filter((s) => s.end > since && s.end <= now).sort((a, b) => a.end - b.end);
  for (const s of ended) run = s.state === "planned" || s.state === "moved" ? run + 1 : 0;
  return run;
}

/** Time to ask: enough ignored in a row, and not asked in the last two weeks. */
export const shouldAskAboutReminders = (run: number, lastAsked: number | null, now: number) =>
  run >= IGNORED_LIMIT && (lastAsked == null || now - lastAsked > ASK_AGAIN_DAYS * 86_400_000);
