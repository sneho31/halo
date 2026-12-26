/* Clean task names from natural sentences, and where the date and the length sit in the text. */
import { parseTask, tidyWords } from "../ruleParser";

const tue = new Date(2026, 11, 22, 14).getTime();   // Tuesday 22 Dec 2026, 14:00
const p = (text: string) => parseTask(text, tue);
const due = (text: string) => { const d = p(text).deadline; return d == null ? null : new Date(d).getDate(); };

describe("a clean name", () => {
  test.each([
    ["I have to return the library books on Thursday, should take 20 minutes", "Return the library books"],
    ["the budget is due friday and will take 3 hours", "The budget"],
    ["remind me to water the plants tomorrow morning", "Water the plants"],
    ["prepare handouts for Monday's workshop, an hour and a half", "Prepare handouts for Monday's workshop"],
    ["Finish the slides before Monday's meeting, 2 hours", "Finish the slides before Monday's meeting"],
    ["Write tomorrow's agenda, 20 minutes", "Write tomorrow's agenda"],
    ["paint the fence before Friday evening it takes two hours", "Paint the fence"],
    ["I need to finish my thesis chapter by Sunday night and it will take about 4 hours", "Finish my thesis chapter"],
    ["my tax form is due on Friday, it should take around 2 hours", "My tax form"],
    ["i gotta fix my bike by friday it will probably take me 2 hours", "Fix my bike"],
    ["Rehearse the speech on Monday, I think 3 hours", "Rehearse the speech"],
    ["Finish the poster by the end of this week, about 6 hours", "Finish the poster"],
    ["ok so I still need to sort the garage by saturday, like 1 hour", "Sort the garage"],
  ])("%s", (text, title) => { expect(p(text).title).toBe(title); });

  test.each([
    "Book a table for Saturday", "Read a novel for an hour", "Think about the gift by Friday", "Buy more milk tomorrow",
    "Say thanks to grandma tonight, 10 minutes", "Plan mom's birthday dinner by Tuesday, 1 hour", "Finish that drawing I started, 2 hours, Friday",
  ])("real words are never taken out: %s", (text) => {
    const words = text.replace(/\s*,?\s*(?:by |for )?(Saturday|Friday|Tuesday|tomorrow|tonight|an hour|\d+ (?:hours?|minutes))(?=,|$)/g, "").replace(/,.*$/, "").trim();
    expect(p(text).title).toBe(words);
  });

  test("a curly apostrophe reads like a straight one, and is still highlighted", () => {
    const r = p("Plan mom’s dinner by Friday");
    expect(r.title).toBe("Plan mom's dinner");
    expect(r.highlights[0]).toEqual([0, 17]);
  });

  test("the dates and lengths come from the full sentence, never from the cleaned one", () => {
    for (const text of ["I think I need to call Sam by Friday and it will take about 45 minutes", "the budget is due friday and will take 3 hours", "remind me to stretch tonight for 10 minutes"]) {
      const a = p(text), b = p(tidyWords(text));
      expect([a.deadline, a.estimate, a.kind]).toEqual([b.deadline, b.estimate, b.kind]);
    }
  });

  test("the small words are not highlighted", () => {
    const text = "I gotta fix my bike by friday, it will take me 2 hours";
    expect(p(text).highlights.map(([a, b]) => text.slice(a, b))).toEqual(["fix my bike", "friday", "2 hours"]);
  });

  test("nothing left for a name is said so", () => {
    expect(p("by Friday, 3 hours").unnamed).toBe(true);
    expect(p("Pay rent by Friday").unnamed).toBeUndefined();
  });
});

describe("where the date and the length sit", () => {
  const parts = (text: string) => Object.fromEntries(Object.entries(p(text).said).map(([k, r]) => [k, text.slice(r![0], r![1])]));
  test.each([
    ["Finish report by Friday, about 3 hours", { day: "by Friday", length: "about 3 hours" }],
    ["Send the form tomorrow at 5pm", { day: "tomorrow", time: "at 5pm" }],
    ["Pay rent by the 28th, 10 min", { day: "by the 28th", length: "10 min" }],
    ["Learn chess in 2 weeks, two hours", { day: "in 2 weeks", length: "two hours" }],
    ["Clean the desk", {}],
  ])("%s", (text, want) => { expect(parts(text)).toEqual(want); });

  test("a weekday that describes the next word is part of the name, not the date", () => {
    expect(p("Slides for Monday meeting").said).toEqual({});
    expect(p("Slides for Monday meeting by Thursday")).toMatchObject({ title: "Slides for Monday meeting", deadlineState: "solid" });
    expect(due("Slides for Monday meeting by Thursday")).toBe(24);
    expect(due("Slides for Monday meeting")).toBe(28);
    expect(due("Finish the slides before Monday's meeting")).toBe(28);
    expect(due("Write tomorrow's agenda")).toBe(23);
    expect(due("Write tomorrow's agenda by Friday")).toBe(25);
  });
});
