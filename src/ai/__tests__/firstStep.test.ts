import { suggestFirstStep } from "../firstStep";
test("a concrete first step for each kind of task", () => {
  expect(suggestFirstStep("Write the client report", "focus")).toMatch(/3 main headings/);
  expect(suggestFirstStep("Slides for the design review", "focus")).toMatch(/slide titles/);
  expect(suggestFirstStep("Read chapter 4", "learning")).toMatch(/3 questions/);
  expect(suggestFirstStep("Sort out tax papers", "routine")).toMatch(/papers/);
  expect(suggestFirstStep("Something else", "focus")).toMatch(/done/);
});
