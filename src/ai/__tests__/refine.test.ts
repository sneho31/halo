import { readAnswer } from "../gemmaFormat";
import { MESSY, total } from "../messyCases";
import { merge, worthAsking } from "../refine";
import { parseTask } from "../ruleParser";
import S22 from "./gemmaS22.json";

const now = new Date(2026, 11, 1, 9).getTime();
const rules = MESSY.map((k) => parseTask(k.text, now));
const merged = MESSY.map((k, i) => merge(rules[i], readAnswer(S22[i].raw, k.text)!).parsed);
const asAnswer = (p: ReturnType<typeof parseTask>) => ({ title: p.title, type: p.type, minutes: p.effortState === "assumed" ? null : p.estimate ?? null });

test("on the real S22 answers, rules + Gemma beat either alone, and invent nothing", () => {
  const r = total(rules.map(asAnswer));
  const g = total(S22.map((x, i) => readAnswer(x.raw, MESSY[i].text)));
  const m = total(merged.map(asAnswer));
  expect(m.points).toBeGreaterThan(Math.max(r.points, g.points));
  expect(m.invented).toBe(0);
  expect(m.minutes).toBeGreaterThanOrEqual(r.minutes);
});

test("what the rules understood, and what the user changed, stay", () => {
  const p = parseTask("history presentation by thursday, 4 hrs", now);
  const { parsed, ai } = merge(p, { title: "history presentation", type: "focus", minutes: null, said: "6 hours" });
  expect(parsed.estimate).toBe(240);
  expect(ai).not.toContain("effort");
  expect(merge(p, { title: "Other", type: "routine", minutes: null }, { title: true, type: true }).ai).toEqual([]);
  expect(worthAsking(p, "history presentation by thursday, 4 hrs")).toBe(true);
  expect(worthAsking(p, "gym")).toBe(false);
});
