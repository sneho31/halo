import * as art from "../../mascot/art";
import { doodleAt, picksFor } from "../../mascot/doodleArt";
import * as scenes from "../scenes";

/**
 * On the phone the drawing runs on the animation thread, where a function has only what it brought along.
 * Tests run on one thread, so anything left behind goes unnoticed. Here every function is rebuilt from its
 * own source, the way the phone does it, and has to draw the same.
 */
type Worklet = { name: string; __initData?: { code: string }; __closure?: unknown[] };
const rebuilt = new Map<unknown, unknown>();

function sent(v: unknown): unknown {
  if (typeof v !== "function") return v;
  const w = v as unknown as Worklet;
  if (!w.__initData) throw new Error(`${w.name} needs "worklet" as its first line`);
  if (!rebuilt.has(v)) {
    const self = { __closure: [] as unknown[] };
    rebuilt.set(v, new Function(`return ${w.__initData.code}`)().bind(self));
    self.__closure = (w.__closure ?? []).map(sent);
  }
  return rebuilt.get(v);
}
const onPhone = <M extends object>(file: M) => Object.fromEntries(Object.entries(file).map(([k, v]) => [k, sent(v)])) as M;

test.each(art.MOODS)("%s draws the same on the animation thread", (mood) => {
  const phone = onPhone(art);
  for (let t = 0; t < 6; t += 0.25) {
    const draw = (a: typeof art) => a.frameOf(mood, a.withBlink(a.switchPose(a.stillPose("hello"), a.poseAt(mood, t), 0.7), 0.4), t, true);
    expect(draw(phone)).toEqual(draw(art));
  }
});

test("so do the marks beside his head", () => {
  const phone = onPhone({ doodleAt });
  const picks = art.MOODS.flatMap((m) => picksFor(m, 8));
  for (let t = 0; t < picks.length * 1.5; t += 0.21) expect(phone.doodleAt(picks, t)).toEqual(doodleAt(picks, t));
});

test("so do both openings", () => {
  const phone = onPhone(scenes);
  const from = { x: 176, y: 459, k: 0.42 }, home = { x: 176, y: 345, k: 0.42 };
  const cols = { hero: art.ICON, on: art.BP.light, page: "#F1F7F7", hole: "#12393E", shadow: "#D4E1E1" };
  for (let t = 0; t <= scenes.FIRST; t += 0.05) {
    for (const u of [0, 0.4, 1]) expect(phone.waitScene(t, u)).toEqual(scenes.waitScene(t, u));
    expect([phone.covered(t, 494), phone.ducked(t), phone.headIn(t), phone.headDrop(t)]).toEqual([scenes.covered(t, 494), scenes.ducked(t), scenes.headIn(t), scenes.headDrop(t)]);
    expect(phone.firstScene(t, from, home, 780, cols)).toEqual(scenes.firstScene(t, from, home, 780, cols));
  }
});
