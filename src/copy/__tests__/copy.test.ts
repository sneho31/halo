import * as copy from "..";

/** Collect every string in the copy module (except the banned list itself). */
function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === "string") out.push(x);
  else if (x && typeof x === "object") for (const v of Object.values(x)) strings(v, out);
  return out;
}

test("no banned words in any app text", () => {
  const { BANNED, ...rest } = copy;
  const all = strings(rest).map((s) => s.toLowerCase());
  for (const word of BANNED) {
    const re = new RegExp(`\\b${word}\\b`);
    expect(all.filter((s) => re.test(s))).toEqual([]);
  }
});
