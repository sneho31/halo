/*
  A first small step. Starting is the hardest part; a concrete first step makes it easier, and breaking a
  task down makes estimates more honest (research/reports/HALO margins and progress check-in.md). Rules only: a
  suggestion the user can take, change or skip.
*/
import type { TaskType } from "../engine/types";

/** Tasks this long or longer are worth a first step: HALO shows how on one of them (state/questions.ts). */
export const STEP_PROMPT_MIN = 60;

export function suggestFirstStep(title: string, type: TaskType): string {
  const t = title.toLowerCase();
  if (/report|proposal|essay|thesis|blog|article|draft|write|letter|application/.test(t)) return "Open a blank page and write the 3 main headings";
  if (/slides?|deck|presentation|pitch|poster/.test(t)) return "Sketch 5 slide titles on paper";
  if (/read|chapter|study|revise|exam|learn|course|lecture|notes/.test(t)) return "Skim the headings and write down 3 questions";
  if (/call|phone|ring/.test(t)) return "Find the number and note what you need to ask";
  if (/email|reply|message/.test(t)) return "Write the first sentence of the reply";
  if (/clean|tidy|laundry|groceries|shop|garage|room/.test(t)) return "Set a 10-minute timer and start with the easiest part";
  if (/code|bug|fix|website|app|api|debug/.test(t)) return "Reproduce the problem and write down the steps";
  if (/tax|bill|form|papers|documents|bank/.test(t)) return "Gather the papers you need in one place";
  if (/practi[cs]e|guitar|piano|gym|run|train/.test(t)) return "Get set up and do 5 minutes of warm-up";
  return type === "learning" ? "Collect the material you need in one place" : type === "routine" ? "Get everything you need ready on the table" : "Write down what 'done' looks like in one line";
}
