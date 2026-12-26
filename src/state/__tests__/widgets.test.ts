import type { Commitment, Session, Task } from "../../engine/types";
import { palFor } from "../../mascot/pal";
import { contrast } from "../../ui/color";
import { paletteFor, THEME_KEYS, type Mode } from "../../ui/theme";
import { onWidgetAct, takeWidgetAct, widgetRedirect } from "../widgetLink";
import { widgetColours, widgetSnapshot } from "../widgets";

// Friday 11 Dec 2026, 17:20
const NOW = new Date(2026, 11, 11, 17, 20).getTime();
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

const task = (id: string, title: string, extra: Partial<Task> = {}): Task => ({
  id, title, source: title, deadline: at(18, 23, 59), estimate: 60, effortSource: "words", type: "focus",
  createdAt: at(1, 9), doneMin: 0, ...extra,
});
const ses = (id: string, taskId: string, start: number, end: number, state: Session["state"] = "planned"): Session =>
  ({ id, taskId, start, end, state, reason: "", more: [] });

const tasks = [task("essay", "Essay draft"), task("bill", "Pay the electricity bill", { type: "routine", estimate: 15 }), task("old", "Finished", { done: true })];
const sessions = [
  ses("s0", "essay", at(11, 9), at(11, 10), "done"),
  ses("s1", "essay", at(11, 17, 30), at(11, 18, 15)),
  ses("s2", "bill", at(11, 18, 30), at(11, 18, 45)),
  ses("s3", "essay", at(12, 10), at(12, 11)),
  ses("gone", "essay", at(11, 12), at(11, 13), "moved"),
  ses("x", "old", at(11, 19), at(11, 20)),
];
const gym: Commitment = { id: "gym", title: "Gym", days: [5], start: 19 * 60, end: 20 * 60 };
const input = { now: NOW, realNow: NOW, tasks, sessions, commitments: [gym], c: paletteFor("teal", "light"), mode: "light" as const, pal: palFor("teal", "light") };

describe("widget snapshot", () => {
  it("lists what is still to come today and tomorrow, fixed times too, in order", () => {
    const s = widgetSnapshot(input);
    expect(s.s.map((x) => x.title)).toEqual(["Essay draft", "Pay the electricity bill", "Gym", "Essay draft"]);
    expect(s.s[2]).toMatchObject({ fixed: true, task: "", from: "7:00 PM", to: "8:00 PM", dur: "1 h" });
    expect(s.s[1]).toMatchObject({ fixed: false, task: "bill", from: "6:30 PM", dur: "15 m", due: "Fri 18 Dec" });
    expect(s.s[2].due).toBe("");
  });

  it("counts today's sessions done for the day's-done line, and names the day", () => {
    const s = widgetSnapshot(input);
    expect(s.key).toBe(20261211);
    expect(s.total).toBe(4);   // s0, s1, s2 and the finished task's session; not the moved one
    expect(s.done).toBe(2);    // s0 done, and the finished task's
  });

  it("says how many tasks are at risk, and nothing when all is well", () => {
    expect(widgetSnapshot(input).look).toMatch(/^$|^\d+ tasks? at risk$/);
    const short = { ...tasks[0], estimate: 600, deadline: at(12, 12) };
    expect(widgetSnapshot({ ...input, tasks: [short] }).look).toBe("1 task at risk");
  });

  it("moves every time onto the phone's clock when the app's clock was moved for a demo", () => {
    const shift = 3 * 60 * 60_000;
    const s = widgetSnapshot({ ...input, realNow: NOW + shift });
    expect(s.s[0].start).toBe(at(11, 17, 30) + shift);
    expect(s.s[0].from).toBe("5:30 PM");   // the words stay as HALO shows them
  });

  it("carries the theme's colours and plain words only", () => {
    const s = widgetSnapshot({ ...input, c: paletteFor("teal", "dark"), mode: "dark" });
    expect(s.dark).toBe(true);
    expect(s.c.primary).toMatch(/^#/);
    expect(Object.values(s.l).every((v) => typeof v === "string")).toBe(true);
    expect(s.l.left).toBe("{x} left");
  });
});

describe("widget colours", () => {
  const all = THEME_KEYS.flatMap((t) => (["light", "dark", "black"] as Mode[]).map((m) => [t, m] as const));

  it.each(all)("%s %s: text and icons are easy to read on the layer they stand on", (theme, mode) => {
    const w = widgetColours(paletteFor(theme, mode), mode);
    for (const [ink, on] of [["onHero", "hero"], ["onHero2", "hero"], ["nowPale", "hero"], ["ink", "base"], ["ink2", "base"], ["ink", "card"], ["ink2", "card"], ["ink3", "card"],
      ["onGo", "go"], ["onHero", "quiet"], ["onMain", "main"], ["onKey", "key"], ["warnFg", "warnBg"]]) {
      expect([ink, on, contrast(w[ink], w[on]) >= 4.5]).toEqual([ink, on, true]);
    }
  });

  it.each(all)("%s %s: every layer can be told from the one under it", (theme, mode) => {
    const w = widgetColours(paletteFor(theme, mode), mode);
    for (const [top, under, least] of [["hero", "base", 1.25], ["card", "cardEdge", 1.12], ["cardEdge", "base", 1.03], ["go", "hero", 3], ["now", "track", 2.5]] as const) {
      expect([top, under, contrast(w[top], w[under]) >= least]).toEqual([top, under, true]);
    }
  });

  it("sends the dark colours too when HALO follows the phone, and none when a mode was chosen", () => {
    const both = widgetSnapshot({ ...input, night: { c: paletteFor("teal", "dark"), pal: palFor("teal", "dark") } });
    expect(both.night).toEqual(widgetColours(paletteFor("teal", "dark"), "dark"));
    expect([...both.halo.hello, ...both.halo.happy].every((x) => x.night)).toBe(true);
    expect(widgetSnapshot(input).night).toBeUndefined();
  });

  it("draws HALO in two moods from the same six shapes", () => {
    const { hello, happy } = widgetSnapshot(input).halo;
    for (const parts of [hello, happy]) expect(parts.map((x) => x.d.startsWith("M"))).toEqual(Array(6).fill(true));
    expect(happy[3].d).not.toBe(hello[3].d);   // smiling eyes
  });
});

describe("before HALO is first opened", () => {
  // Android draws the widget picker and a fresh widget from its own files, so those must say the same as the app
  const { readFileSync } = jest.requireActual<{ readFileSync: (file: string, as: "utf8") => string }>("fs");
  const res = (file: string) => readFileSync("modules/halo-live/android/src/main/res/" + file, "utf8");

  it.each([["light", "values"], ["dark", "values-night"]] as const)("the %s colours in the phone's files are Calm Teal's", (mode, dir) => {
    const file = Object.fromEntries([...res(`${dir}/halo_widget_colors.xml`).matchAll(/name="halo_w_(\w+)">(#\w+)</g)].map((m) => [m[1], m[2].toLowerCase()]));
    const c = paletteFor("teal", mode), pal = palFor("teal", mode), w = widgetColours(c, mode);
    const want: Record<string, string> = { kind: c.typeRoutine, kind2: c.typeLearning, halo_body: pal.body, halo_low: pal.low, halo_eye: pal.eye, halo_now: pal.now, halo_now_low: pal.nowLow };
    for (const k of Object.keys(w)) {
      const name = k.replace(/[A-Z]/g, (x) => "_" + x.toLowerCase());
      if (name in file) want[name] = w[k];
    }
    expect(Object.keys(file)).toHaveLength(34);
    expect(file).toEqual(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v.toLowerCase()])));
  });

  it("HALO on the Quick add widget is the app's own drawing", () => {
    const drawn = [...res("drawable/halo_w_halo.xml").matchAll(/pathData="([^"]+)"/g)].map((m) => m[1]);
    expect(drawn).toEqual(widgetSnapshot(input).halo.hello.map((x) => x.d));
  });
});

describe("widget links", () => {
  it("turns a button's link into Today and keeps the action for HALO", () => {
    const cb = jest.fn();
    onWidgetAct(cb);
    expect(widgetRedirect("halo://widget?act=done&s=s%3A1")).toBe("/today");
    expect(cb).toHaveBeenCalled();
    expect(takeWidgetAct()).toEqual({ act: "done", session: "s:1" });
    expect(takeWidgetAct()).toBeNull();
    onWidgetAct(null);
  });

  it("opens the check-in from a finished day, which belongs to no session", () => {
    expect(widgetRedirect("halo://widget?act=checkin")).toBe("/today");
    expect(takeWidgetAct()).toEqual({ act: "checkin" });
    expect(widgetRedirect("halo://widget?act=focus")).toBe("/today");   // without a session there is nothing to start
    expect(takeWidgetAct()).toBeNull();
  });

  it("leaves other links alone and ignores unknown actions", () => {
    expect(widgetRedirect("/task/abc")).toBe("/task/abc");
    expect(widgetRedirect("widget?act=dance&s=1")).toBe("/today");
    expect(takeWidgetAct()).toBeNull();
  });
});
