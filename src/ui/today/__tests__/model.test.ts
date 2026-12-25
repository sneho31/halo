import { atMinutes, startOfDay } from "../../../engine/time";
import { buildDay, nextLabel, nextUp, statusLine, type Seg } from "../model";
import { sampleDay } from "../testing/sample";

const real = new Date(2026, 10, 30, 10, 0).getTime();   // any day works: the sample fixes the clock at 19:05
const input = sampleDay(real);
const day = startOfDay(real);
const at = (h: number, m = 0) => atMinutes(day, h * 60 + m);
const items = (segs: Seg[]) => segs.filter((g) => g.kind === "item").map((g) => g.item!);

describe("Today model", () => {
  test("the Now card shows the session in progress", () => {
    const up = nextUp(input.sessions, input.now);
    expect(up?.id).toBe("s2");
    expect(nextLabel(up!, input.now)).toBe("Now");
  });

  test("labels for the next session", () => {
    const s3 = input.sessions.find((s) => s.id === "s3")!;
    expect(nextLabel(s3, at(19, 20))).toBe("Next · starts in 25 min");
    expect(nextLabel(s3, at(19, 45))).toBe("Now");
    expect(nextLabel(s3, at(16, 0))).toBe("Next · Today, 7:45\u00a0PM");   // more than 3 h away: show the time
  });

  test("status line counts what is left today, from now", () => {
    // s2 has 25 min left, s3 45 min, s4 40 min; s1 is done
    expect(statusLine(input.sessions, input.now)).toEqual({ count: 3, minutes: 110 });
  });

  test("parts of the day, in time order; back-to-back sessions of one task become one group", () => {
    const parts = buildDay(input, input.now);
    expect(parts.map((p) => p.part)).toEqual(["Morning", "Evening"]);
    expect(items(parts[0].segs).map((i) => i.kind === "fixed" && i.title)).toEqual(["Morning run", "Work"]);
    const evening = items(parts[1].segs);
    expect(evening.map((i) => i.kind)).toEqual(["session", "group", "session", "free"]);
    const group = evening[1];
    expect(group.kind === "group" && group.sessions.map((s) => s.id)).toEqual(["s2", "s3"]);
    expect(group.kind === "group" && group.nextId).toBe("s2");
  });

  test("free until bedtime counts from the end of everything on the day, and only to bed", () => {
    const late = { ...input, profile: { ...input.profile, wake: 10 * 60, sleep: 2 * 60 + 30 }, commitments: [{ id: "e", title: "Electronics", days: [], date: "2026-11-30", start: 21 * 60, end: 25 * 60 }] };
    const free = (x: typeof late) => items(buildDay(x, x.now).at(-1)!.segs).find((i) => i.kind === "free");
    expect(free(late)).toMatchObject({ start: at(25) + 1, minutes: 90 });   // 1:00 to 2:30, not from 21:00
    expect(items(buildDay(late, late.now).at(-1)!.segs).at(-1)?.kind).toBe("free");
    expect(free({ ...late, profile: { ...late.profile, sleep: 75 } })).toBeUndefined();   // 15 min is not worth a card
    expect(free({ ...late, now: at(25, 30) })).toMatchObject({ start: at(25, 30) + 1, minutes: 60 });   // later on, from now
  });

  test("long fixed blocks are one compact row with a dashed rail; card height follows duration", () => {
    const parts = buildDay(input, input.now);
    const work = parts[0].segs.find((g) => g.item?.kind === "fixed" && g.item.title === "Work")!;
    expect(work).toMatchObject({ long: true, compact: true, h: 52, hours: [] });
    const run = parts[0].segs.find((g) => g.item?.kind === "fixed" && g.item.title === "Morning run")!;
    expect(run.h).toBe(54);   // 45 min × 1.2 px
    const group = parts[1].segs.find((g) => g.item?.kind === "group")!;
    expect(group.h).toBe(176);
  });

  test("gaps are labelled as breaks between sessions, free time otherwise", () => {
    const labels = buildDay(input, input.now).flatMap((p) => p.segs).filter((g) => g.kind === "gap" && g.label).map((g) => g.label);
    // 8:15 → 9:00 between fixed times; 18:15 → 18:30 is too short for a label; 20:30 → 21:00 (30 min still counts as a break)
    expect(labels).toEqual(["45 m free", "30 m break"]);
  });

  test("the now line: none inside a group (the group draws its own tick), before or after everything otherwise", () => {
    expect(buildDay(input, input.now)[1].now).toBeNull();
    expect(buildDay({ ...input, now: at(17, 0) }, at(17, 0))[1].now).toBe("before");
    expect(buildDay({ ...input, now: at(22, 45) }, at(22, 45))[1].now).toBe("after");
    const inGap = buildDay({ ...input, now: at(20, 45) }, at(20, 45))[1].now;
    expect(inGap).toMatchObject({ inside: false, pct: 0.5 });   // halfway through the 20:30 → 21:00 break
  });
});
