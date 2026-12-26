import { useEffect, useMemo, useRef } from "react";
import { AppState, Platform, type HostInstance } from "react-native";
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withSequence, withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnUI } from "react-native-worklets";
import { offerSpot, stage, useLaunching } from "../launch/stage";
import { BIG, BOX_BIG, BOX_SMALL, frameOf, MARK_INK, MOODS, poseAt, ROUND, STILL, stillPose, switchPose, withBlink, type Mood, type Pal } from "./art";

const APath = Animated.createAnimatedComponent(Path);
const WEB = Platform.OS === "web";
/** a colour that changes while he moves. In a browser react-native-svg ignores an animated `fill`, so there it is a style */
export function ink(fill: string): { fill?: string } {
  "worklet";
  return WEB ? ({ style: { fill } } as object) : { fill };
}
/** a big HALO plays his mood for about this long, then settles on a still moment of it */
const PLAY = 12;
/** while busy (listening, working something out) he keeps going for as long as he is shown */
const BUSY: Record<Mood, boolean> = { hello: false, happy: false, explaining: false, quiet: false, listening: true, thinking: true, puzzled: false, worried: false, focus: false, pause: false };
const SWITCH = 0.3;
/** once he has settled he still blinks now and then, for a minute; then he is a still picture until his mood changes */
const BLINKS_FOR = 60;

/** a moment he can rest on: eyes open (or shut on purpose, as in pause) */
function settled(m: Mood, at: number): boolean {
  "worklet";
  const s = poseAt(m, at);
  if (s.eyes === "shut") return m === "pause";
  return s.eyes === "smile" || (s.h ?? 1) >= 0.6;
}
/** where his clock stops: small faces play up to their still moment; big ones play a while and stop on a round */
export function stopAt(m: Mood, t0: number, big: boolean): number {
  "worklet";
  if (BUSY[m]) return t0 + 3600;
  if (!big) return Math.max(t0, STILL[m]);
  let at = STILL[m];
  for (let n = 1; n < 99 && (at < t0 + PLAY || !settled(m, at)); n++) at = STILL[m] + n * ROUND[m];
  return at;
}

/**
 * HALO himself: round, two pill eyes and his halo worn crooked. He plays his mood when it arrives, then settles;
 * a new mood blends from wherever he is (open eyes morph into the smile, other eyes change behind a blink).
 * With reduced motion he is a still picture of each mood. Everything moves on the UI thread.
 *
 * Under a launch animation he waits, and plays his mood when it is over. `landing` makes this one the place the first
 * launch lands on: he is hidden until the flying HALO arrives. `start` starts his mood's clock part way through (where
 * the launch left him).
 */
export function Round({ mood, size, pal, label, start = 0, landing }: { mood: Mood; size: number; pal: Pal; label: string; start?: number; landing?: boolean }) {
  const big = size >= BIG;
  const box = big ? BOX_BIG : BOX_SMALL;
  const width = size, height = (size * box[3]) / box[2];
  const reduced = useReducedMotion();
  const hold = useLaunching();

  const t = useSharedValue(start);
  const cur = useSharedValue<Mood>(mood);
  const prev = useSharedValue<Mood>(mood);
  const prevT = useSharedValue(0);
  const sw = useSharedValue(1);
  const bk = useSharedValue(0);
  const still = useSharedValue(reduced ? 1 : 0);

  const frame = useDerivedValue(() => {
    const m = cur.get(), u = sw.get(), calm = still.get() === 1, at = calm ? 0 : t.get();
    let s = calm ? stillPose(m) : poseAt(m, at);
    if (u < 1) { const p = prev.get(); s = switchPose(calm ? stillPose(p) : poseAt(p, prevT.get()), s, u); }
    const f = frameOf(m, withBlink(s, bk.get()), at, big);
    // the new mood's marks come in with it
    if (u < 1) { f.o0 = (f.o0 as number) * u; f.o1 = (f.o1 as number) * u; f.o2 = (f.o2 as number) * u; }
    return f;
  });
  const inks = useMemo(() => Object.fromEntries(MOODS.map((m) => [m, pal[MARK_INK[m]]])) as Record<Mood, string>, [pal]);
  const mark = (i: 0 | 1 | 2) => () => {
    "worklet";
    const f = frame.get();
    return { d: f["m" + i] as string, fillOpacity: f["o" + i] as number, ...ink(inks[cur.get()]) };
  };
  const m0 = useAnimatedProps(mark(0));
  const m1 = useAnimatedProps(mark(1));
  const m2 = useAnimatedProps(mark(2));
  const body = useAnimatedProps(() => ({ d: frame.get().body as string }));
  const shade = useAnimatedProps(() => ({ d: frame.get().shade as string }));
  const shadow = useAnimatedProps(() => ({ d: frame.get().shadow as string }));
  const eyes = useAnimatedProps(() => ({ d: frame.get().eyes as string }));
  const ringLow = useAnimatedProps(() => ({ d: frame.get().ringLow as string }));
  const ringTop = useAnimatedProps(() => ({ d: frame.get().ringTop as string }));

  /** runs his clock from t0 (or from where it is) to its stop */
  const play = (t0: number) => {
    "worklet";
    const from = t0 < 0 ? t.get() : t0, to = stopAt(cur.get(), from, big);
    cancelAnimation(t);
    t.set(from);
    if (to > from) t.set(withTiming(to, { duration: (to - from) * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
  };
  const switchTo = (m: Mood, go: boolean) => {
    "worklet";
    cancelAnimation(t);
    prev.set(cur.get());
    prevT.set(t.get());
    cur.set(m);
    t.set(0);
    sw.set(0);
    sw.set(withTiming(1, { duration: SWITCH * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    if (go) play(0);
  };

  // a new mood blends in from the last one
  const shown = useRef(mood);
  useEffect(() => {
    if (shown.current === mood) return;
    shown.current = mood;
    scheduleOnUI(switchTo, mood, !reduced && !hold);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood]);

  // reduced motion: a still picture. Under a launch animation he starts when it is over
  useEffect(() => {
    still.set(reduced ? 1 : 0);
    if (reduced) { cancelAnimation(t); return; }
    if (!hold) scheduleOnUI(play, -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, hold]);

  // blinks now and then once he has settled (busy moods blink on their own)
  useEffect(() => {
    if (reduced || hold || BUSY[mood]) return;
    const begin = Date.now() + Math.max(0, stopAt(mood, mood === shown.current ? start : 0, big) - (mood === shown.current ? start : 0)) * 1000;
    const end = begin + BLINKS_FOR * 1000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = () => {
      timer = setTimeout(() => {
        const now = Date.now();
        if (now > end) return;
        if (now >= begin && AppState.currentState === "active") {
          bk.set(withSequence(withTiming(1, { duration: 70, reduceMotion: ReduceMotion.Never }), withTiming(0, { duration: 120, reduceMotion: ReduceMotion.Never })));
        }
        next();
      }, 3500 + Math.random() * 3000);
    };
    next();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, reduced, hold, big]);

  // the landing spot: tells the launch where his feet are, and stays hidden while the flying HALO covers it
  const ref = useRef<HostInstance>(null);
  useEffect(() => {
    if (!landing) return;
    return offerSpot((done) => {
      const v = ref.current;
      if (!v) { done(null); return; }
      v.measureInWindow((x, y, w, h) => done(w > 0 ? { x: x + ((250 - box[0]) / box[2]) * w, y: y + ((430 - box[1]) / box[3]) * h, k: w / box[2] } : null));
    });
  }, [landing, box]);
  const cover = useAnimatedStyle(() => ({ opacity: landing ? 1 - stage.cover.get() : 1 }));

  return (
    <Animated.View ref={ref} collapsable={false} style={[{ width, height }, cover]} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={width} height={height} viewBox={box.join(" ")}>
        <APath animatedProps={m0} />
        <APath animatedProps={m1} />
        <APath animatedProps={m2} />
        <APath animatedProps={body} fill={pal.body} />
        <APath animatedProps={shade} fill={pal.low} />
        <APath animatedProps={shadow} fill={pal.low} />
        <APath animatedProps={eyes} fill={pal.eye} />
        <APath animatedProps={ringLow} fill={pal.nowLow} />
        <APath animatedProps={ringTop} fill={pal.now} />
      </Svg>
    </Animated.View>
  );
}
