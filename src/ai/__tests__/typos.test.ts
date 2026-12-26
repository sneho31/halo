import { renderHook, waitFor } from "@testing-library/react-native";
import type { GemmaAnswer } from "../gemmaFormat";
import { applyFixes, editDistance, hold, typoFixes } from "../refine";
import { fixTypos, parseTask } from "../ruleParser";

// a stand-in for the model on the phone: answers come from this table
const answers: Record<string, GemmaAnswer> = {};
jest.mock("../model", () => ({ hasModel: () => true }));
jest.mock("../gemma", () => ({
  loadModel: async () => {},
  askGemma: async (text: string) => ({ answer: answers[text] ?? null, raw: "", ms: 1, tokensPerSecond: 1 }),
}));
import { useGemma } from "../useGemma";

const now = new Date(2026, 11, 19, 16, 0).getTime();   // Saturday 19 Dec, 16:00
const day = (ms?: number) => (ms == null ? null : new Date(ms).toDateString());
const said = (text: string, p: ReturnType<typeof parseTask>) => p.highlights.map(([a, b]) => text.slice(a, b));

describe("rule parser: short words and typos", () => {
  test("tmrw and friends mean tomorrow, and leave the title", () => {
    for (const w of ["tmrw", "tmr", "tomorow", "tommorow", "2moro"]) {
      const p = parseTask(`call mom ${w} 20 min`, now);
      expect(p.title).toBe("Call mom");
      expect(day(p.deadline)).toBe("Sun Dec 20 2026");
      expect(p.deadlineState).toBe("solid");
    }
  });

  test("misspelled weekdays are still dates", () => {
    expect(day(parseTask("report by wensday", now).deadline)).toBe("Wed Dec 23 2026");
    expect(day(parseTask("slides due thrusday", now).deadline)).toBe("Thu Dec 24 2026");
    expect(parseTask("slides due thrusday", now).title).toBe("Slides");
  });

  test("the weekend ends on Sunday, and HALO asks", () => {
    const p = parseTask("clean room this weekend 45m", now);
    expect(p.title).toBe("Clean room");
    expect(day(p.deadline)).toBe("Sun Dec 20 2026");
    expect(p.deadlineState).toBe("check");
    expect(day(parseTask("trip plan next weekend", now).deadline)).toBe("Sun Dec 27 2026");
    expect(parseTask("plan this week", now).title).toBe("Plan");   // "this week" is still not "this weekend"
  });

  test("known typos are fixed in the title at once; the highlights still follow what was typed", () => {
    const text = "write reprot by monday 2h";
    const p = parseTask(text, now);
    expect(p.title).toBe("Write report");
    expect(p.type).toBe("focus");
    expect(p.estimate).toBe(120);
    expect(said(text, p).join(" ")).toContain("reprot");
    expect(parseTask("Presentaton slides due wed", now).title).toBe("Presentation slides");
    expect(fixTypos("Reprot and homwork")).toBe("Report and homework");
  });
});

describe("Gemma's fixes", () => {
  test("edit distance counts a swap as one", () => {
    expect(editDistance("reprot", "report")).toBe(1);
    expect(editDistance("hsitory", "history")).toBe(1);
    expect(editDistance("esay", "essay")).toBe(1);
    expect(editDistance("cat", "dog")).toBe(3);
  });

  test("only spelling fixes are taken, not rewordings", () => {
    const f = typoFixes("Draft hsitory esay", "Draft history essay");
    expect([...f]).toEqual([["hsitory", "history"], ["esay", "essay"]]);
    expect(typoFixes("Do homework", "Complete homework").size).toBe(0);
    expect(typoFixes("Gym", "Go to the gym").size).toBe(0);
  });

  test("fixes go back onto a longer title, keeping capitals", () => {
    const f = new Map([["hsitory", "history"], ["esay", "essay"]]);
    expect(applyFixes("Draft hsitory esay and notes", f)).toBe("Draft history essay and notes");
    expect(applyFixes("Hsitory esay", f)).toBe("History essay");
  });

  test("while typing on, the type Gemma chose stays as long as the rules still say the same", () => {
    const before = parseTask("gym session 1 hour", now);   // rules: focus
    const last = { rules: before, parsed: { ...before, type: "routine" as const }, ai: ["type" as const] };
    const after = parseTask("gym session 1 hour tmrw", now);
    expect(hold(after, last, new Map()).parsed.type).toBe("routine");
    expect(hold(after, last, new Map(), { type: true }).parsed.type).toBe(after.type);   // changed by hand: theirs
  });
});

describe("typing in the Add sheet", () => {
  const run = (text: string) => parseTask(text, now);

  test("a fixed typo never flips back while typing, or when a later answer misses it", async () => {
    answers["draft hsitory esay by friday"] = { title: "Draft history essay", type: "focus", minutes: null };
    // the longer sentence: the small model leaves one typo in
    answers["draft hsitory esay by friday 2h"] = { title: "Draft hsitory essay", type: "focus", minutes: null };

    const { result, rerender } = await renderHook(({ text }: { text: string }) => useGemma(text, run(text), true, {}), { initialProps: { text: "draft hsitory esay by friday" } });
    expect(result.current.parsed?.title).toBe("Draft hsitory esay");   // the rules, at once
    await waitFor(() => expect(result.current.answered).toBe(true));
    expect(result.current.parsed?.title).toBe("Draft history essay");

    await rerender({ text: "draft hsitory esay by friday 2h" });
    expect(result.current.answered).toBe(false);
    expect(result.current.parsed?.title).toBe("Draft history essay");   // held: no jump back to the typo
    expect(result.current.parsed?.estimate).toBe(120);                 // the rules' new length shows at once

    await waitFor(() => expect(result.current.answered).toBe(true));
    expect(result.current.parsed?.title).toBe("Draft history essay");   // the later answer can't undo the fix

    await rerender({ text: "draft esay by friday 2h" });                      // "hsitory" deleted: only its fix goes
    expect(result.current.parsed?.title).toBe("Draft essay");
  });

  test("a title changed by hand is never touched", async () => {
    answers["revise chaptr fuor notes"] = { title: "Revise chapter four notes", type: "learning", minutes: null };
    const { result, rerender } = await renderHook(({ text, locked }: { text: string; locked: { title?: boolean } }) => useGemma(text, run(text), true, locked),
      { initialProps: { text: "revise chaptr fuor notes", locked: {} as { title?: boolean } } });
    await waitFor(() => expect(result.current.answered).toBe(true));
    await rerender({ text: "revise chaptr fuor notes", locked: { title: true } });
    expect(result.current.ai).not.toContain("title");
  });
});
