import { MESSY, passes, score, total, type Answer } from "../messyCases";

const right = MESSY.map<Answer>((k) => ({ title: k.keep.join(" "), type: k.type, minutes: k.minutes }));

test("20 sentences; perfect answers get all 60 points", () => {
  expect(MESSY).toHaveLength(20);
  expect(total(right)).toEqual({ type: 20, minutes: 20, title: 20, invented: 0, points: 60 });
});

test("no answer scores nothing, and an invented duration is counted", () => {
  expect(score(MESSY[0], null)).toEqual({ type: 0, minutes: 0, title: 0, invented: 0 });
  const k = MESSY.find((x) => x.minutes === null)!;
  expect(score(k, { title: k.keep[0], type: k.type, minutes: 30 })).toMatchObject({ minutes: 0, invented: 1 });
});

test("a title with an unwanted word fails, but not for part of a word", () => {
  const k = MESSY.find((x) => x.drop.includes("pls"))!;
  expect(score(k, { title: "Pay the electricity bill pls", type: "routine", minutes: null }).title).toBe(0);
  expect(score(k, { title: "Pay the electricity bill", type: "routine", minutes: null }).title).toBe(1);
});

test("the pass rule: 6 points better, and no more inventing than the rules", () => {
  const t = (points: number, invented = 0) => ({ type: 0, minutes: 0, title: 0, invented, points });
  expect(passes(t(46), t(40))).toBe(true);
  expect(passes(t(45), t(40))).toBe(false);
  expect(passes(t(60, 1), t(40))).toBe(false);
});
