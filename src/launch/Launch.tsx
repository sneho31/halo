import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View, useColorScheme, type LayoutChangeEvent } from "react-native";
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withDelay, withTiming, type DerivedValue, type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { getDb } from "../db/client";
import { getMeta, setMeta } from "../db/repo";
import { between, figure, ICON, marks, toPath, type Pose } from "../mascot/art";
import { palFor } from "../mascot/pal";
import { ink } from "../mascot/Round";
import { usePlan } from "../state/store";
import { mix } from "../ui/color";
import { paletteFor, type Mode } from "../ui/theme";
import { BELOW, covered, duckBy, ducked, FIRST, firstScene, HOLD, LOOK, ramp, SLIDE, STAGE, waiting, waitScene, type FirstCols, type FirstFrame, type Spot } from "./scenes";
import { measureSheet, measureSpot, setLaunch, splashColor, stage } from "./stage";

/*
  The launch animation, over everything, from the first moment the app draws (before fonts and data).
  It starts as an exact copy of the phone's splash screen, so hiding that one shows no change. Then:
  - every opening: HALO waits (still, then glances, blinks, thinks) until the app is ready, looks down, and ducks behind
    Today as it comes up. He never travels to the header: his face there fades in with it;
  - first launch: he ducks away and leaves his halo; it lands, he peeks up through it, hops out, it lands crooked on
    his head and the welcome text comes in. Once, ever; a tap skips it;
  - anywhere else, or with reduced motion: the splash simply fades into the screen.
  What keeps the opening smooth: it starts only when the phone has finished building Today, and from then on nothing is
  drawn again, finished pictures only move.
  On the first launch the real HALO stays hidden until the flying one is exactly on him, then they swap in one frame.
*/

const APath = Animated.createAnimatedComponent(Path);
const LINEAR = Easing.linear;
const NEVER = ReduceMotion.Never;
/** the splash draws him at this scale (dp per unit): its image is 200 dp across */
const K0 = 0.42;
/** the phone's own splash fades out on top of ours (ms): short, and he stands still until it is gone (HOLD) */
SplashScreen.setOptions({ duration: 120 });
/** he keeps waiting for a screen to say where things are for this long (ms); then the splash just fades */
const PATIENCE = 3000;
/** the opening in the ground, per mode (the splash colour, a little lighter in the dark modes) */
const HOLE: Record<Mode, string> = { light: "#12393E", dark: "#1D3E3C", black: "#2A2A2A" };

type Phase = "wait" | "first" | "fade" | "done";

/** keeps asking a screen where something is until it answers (it may not be laid out yet) */
function waitFor<T>(measure: (done: (v: T | null) => void) => void, done: (v: T | null) => void) {
  const until = Date.now() + PATIENCE;
  const ask = () => measure((v) => {
    if (v != null) done(v);
    else if (Date.now() > until) done(null);
    else setTimeout(ask, 60);
  });
  ask();
}

/** goes once two frames in a row came on time, so the phone has caught up with the new screen; after half a second it goes anyway */
function whenCalm(go: () => void) {
  "worklet";
  let first = 0, last = 0, good = 0;
  const frame = (now: number) => {
    if (!first) first = now;
    good = last && now - last < 25 ? good + 1 : 0;
    last = now;
    if (good >= 2 || now - first > 500) go(); else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export function Launch({ ready, failed }: { ready: boolean; failed: boolean }) {
  const reduced = useReducedMotion();
  useColorScheme(); // redraw if the phone's dark setting changes while the splash shows
  const [phase, setPhase] = useState<Phase>("wait");
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [home, setHome] = useState<Spot | null>(null);
  const [pageUp, setPageUp] = useState(false);
  const hidden = useRef(false);
  const begun = useRef(false);
  const chosen = useRef(false);

  const wt = useSharedValue(0);       // the waiting clock
  const look = useSharedValue(0);     // his look down, 0 to 1; at 1 he is a still picture
  const dive = useSharedValue(0);     // how far down behind the page he goes
  const bg = useSharedValue(1);       // the splash colour behind him
  const all = useSharedValue(1);      // everything (fades out at the end of a fade)
  const frozen = useSharedValue(0);   // the waiting clock when the first launch took over

  const splash = splashColor();
  const from: Spot = useMemo(() => (box ? { x: box.w / 2 - 4, y: box.h / 2 + 69, k: K0 } : { x: 0, y: 0, k: K0 }), [box]);

  // the screens under it wait for it: the welcome HALO hides, Today's sheet waits below
  useLayoutEffect(() => {
    if (begun.current) return;   // once: a live reload while developing runs every effect again
    begun.current = true;
    stage.cover.set(1);
    stage.slide.set(-1);
    stage.intro.set(FIRST);
    setLaunch({ launching: true, intro: false });
  }, []);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!box || box.w !== width || box.h !== height) setBox({ w: width, h: height });
    if (!hidden.current) {
      hidden.current = true;
      // the copy is on screen: the phone's own splash can go (one frame later, so it has really been drawn)
      requestAnimationFrame(() => { void SplashScreen.hideAsync().catch(() => {}); });
      if (!reduced) wt.set(withTiming(600, { duration: 600_000, easing: LINEAR, reduceMotion: NEVER }));
    }
  };

  const finish = () => { setPhase("done"); setLaunch({ launching: false }); };

  /** the splash fades into whatever screen is there (and the real HALO fades in a moment later) */
  const fadeOut = () => {
    setPhase("fade");
    scheduleOnUI(() => {
      "worklet";
      stage.slide.set(SLIDE);
      stage.intro.set(FIRST);
      all.set(withTiming(0, { duration: 180, easing: LINEAR, reduceMotion: NEVER }));
      stage.cover.set(withDelay(160, withTiming(0, { duration: 200, easing: LINEAR, reduceMotion: NEVER }, (fin) => { if (fin) scheduleOnRN(finish); })));
    });
  };

  /** Today is there, waiting below the screen: once the phone has caught up, he looks down and it comes up in front of him */
  const startOpen = (sheetTop: number, h: number) => {
    const drop = Math.max(0, h - sheetTop + BELOW), down = duckBy(from, sheetTop);
    scheduleOnUI(() => {
      "worklet";
      stage.drop.set(drop);
      dive.set(down);
      whenCalm(() => {
        const still = Math.max(0, HOLD - wt.get());
        look.set(withDelay(still * 1000, withTiming(1, { duration: LOOK * 1000, easing: LINEAR, reduceMotion: NEVER }, (seen) => {
          if (!seen) return;
          cancelAnimation(wt);
          bg.set(0);
          stage.slide.set(0);
          stage.slide.set(withTiming(SLIDE, { duration: SLIDE * 1000, easing: LINEAR, reduceMotion: NEVER }, (fin) => {
            if (!fin) return;
            stage.cover.set(0);
            all.set(0);
            scheduleOnRN(finish);
          }));
        })));
      });
    });
  };

  // The first launch is drawn at its first moment, and only then does its clock start (runFirst, from the effect below).
  // Started any sooner, the phone shows a flash of wherever the clock stood before.
  const showFirst = (spot: Spot) => { setHome(spot); setPhase("first"); };
  const startFirst = (spot: Spot) => {
    setMeta(getDb(), "intro", "played");
    scheduleOnUI(() => {
      "worklet";
      cancelAnimation(wt);
      frozen.set(wt.get());
      stage.intro.set(0);
      scheduleOnRN(showFirst, spot);
    });
  };
  const runFirst = () => {
    setTimeout(() => setPageUp(true), 760);
    scheduleOnUI(() => {
      "worklet";
      stage.slide.set(SLIDE);
      stage.intro.set(withTiming(FIRST, { duration: FIRST * 1000, easing: LINEAR, reduceMotion: NEVER }, (fin) => {
        if (!fin) return;
        stage.cover.set(0);
        all.set(0);
        scheduleOnRN(finish);
      }));
    });
  };
  const skip = () => {
    scheduleOnUI(() => {
      "worklet";
      cancelAnimation(stage.intro);
      stage.intro.set(FIRST);
      stage.cover.set(0);
      all.set(0);
      scheduleOnRN(finish);
    });
  };

  const choose = () => {
    if (!box) return;
    if (failed) { fadeOut(); return; }
    const s = usePlan.getState();
    const first = s.welcome === "hello" && getMeta(getDb(), "intro") !== "played";
    if (first) {
      // reduced motion: no story, the welcome screen as it ends
      if (reduced) { setMeta(getDb(), "intro", "played"); setLaunch({ intro: true }); fadeOut(); return; }
      setLaunch({ intro: true }); // the welcome HALO gets ready for where the story leaves him
      waitFor(measureSpot, (spot) => (spot ? startFirst(spot) : fadeOut()));
      return;
    }
    if (s.welcome !== "done" || reduced) { fadeOut(); return; }
    waitFor(measureSheet, (top) => (top == null ? fadeOut() : startOpen(top, box.h)));
  };

  // the app is ready: choose how it opens (just after this render, so the screens under it have mounted)
  useEffect(() => {
    if (!ready || !box || chosen.current) return;
    const go = setTimeout(() => { chosen.current = true; choose(); }, 0);
    return () => clearTimeout(go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, box, failed]);

  useEffect(() => {
    if (phase === "first") runFirst();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const root = useAnimatedStyle(() => ({ opacity: all.get() }));
  const back = useAnimatedStyle(() => ({ opacity: bg.get() }));

  if (phase === "done") return null;
  return (
    <Animated.View pointerEvents="auto" onLayout={onLayout} style={[StyleSheet.absoluteFill, root]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {/* mounted again once the app is there, so it is the newest and wins over the screens' own */}
      <StatusBar key={String(ready)} style={phase === "first" && pageUp ? "auto" : "light"} />
      {phase === "first" && home && box ? (
        <First from={from} home={home} h={box.h} w={box.w} splash={splash} frozen={frozen} onSkip={skip} />
      ) : (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: splash }, back]} />
          {box && <Opening from={from} wt={wt} look={look} dive={dive} />}
        </>
      )}
    </Animated.View>
  );
}

/** the layers of HALO himself, bottom to top */
type FigLayer = "mark" | "body" | "shade" | "shadow" | "eyes" | "ringLow" | "ringTop";

function useLook() {
  const theme = usePlan((s) => s.prefs.theme);
  const chosen = usePlan((s) => s.prefs.mode);
  const scheme = useColorScheme();
  const mode: Mode = chosen ?? (scheme === "dark" ? "dark" : "light");
  return { theme, mode };
}

/** every opening: he waits on the splash, looks down, and ducks behind the page that comes up */
function Opening({ from, wt, look, dive }: { from: Spot; wt: SharedValue<number>; look: SharedValue<number>; dive: SharedValue<number> }) {
  // his drawing follows only the waiting and the look: once those stop, it is never drawn again
  const frame = useDerivedValue(() => {
    const sc = waitScene(wt.get(), look.get()), f = figure(sc.s);
    return {
      mark: sc.markO > 0 ? toPath(marks("thinking", sc.scribble, 0)[0].shape) : "", markO: sc.markO,
      body: toPath(f.body), shade: toPath(f.shade), shadow: toPath(f.shadow), eyes: toPath(f.eyes), ringLow: toPath(f.ringLow), ringTop: toPath(f.ringTop),
    } as Record<string, string | number>;
  });
  // The page passes in front of him: he shows through a window that ends at the page's top edge. The window goes up with
  // the page, and he goes back down inside it by the same amount, plus his own way down.
  const pane = useAnimatedStyle(() => ({ transform: [{ translateY: -covered(stage.slide.get(), stage.drop.get()) }] }));
  const him = useAnimatedStyle(() => {
    const v = stage.slide.get();
    return { transform: [{ translateY: covered(v, stage.drop.get()) + dive.get() * ducked(v) }] };
  });
  const layer = (l: FigLayer) => () => {
    "worklet";
    const f = frame.get();
    return { d: f[l] as string, fillOpacity: l === "mark" ? (f.markO as number) : 1 };
  };
  const p0 = useAnimatedProps(layer("mark"));
  const p1 = useAnimatedProps(layer("body"));
  const p2 = useAnimatedProps(layer("shade"));
  const p3 = useAnimatedProps(layer("shadow"));
  const p4 = useAnimatedProps(layer("eyes"));
  const p5 = useAnimatedProps(layer("ringLow"));
  const p6 = useAnimatedProps(layer("ringTop"));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.pane, pane]}>
      <Animated.View style={[s.at, { left: from.x - 250 * from.k, top: from.y - 430 * from.k }, him]}>
        <Svg width={500 * from.k} height={460 * from.k} viewBox="0 0 500 460">
          <APath animatedProps={p0} fill={ICON.mark} /><APath animatedProps={p1} fill={ICON.body} /><APath animatedProps={p2} fill={ICON.low} />
          <APath animatedProps={p3} fill={ICON.low} /><APath animatedProps={p4} fill={ICON.eye} /><APath animatedProps={p5} fill={ICON.nowLow} />
          <APath animatedProps={p6} fill={ICON.now} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/** first launch: the falling HALO, the page coming up over him, then the ring stage around his place on the welcome screen */
function First({ from, home, w, h, splash, frozen, onSkip }: { from: Spot; home: Spot; w: number; h: number; splash: string; frozen: SharedValue<number>; onSkip: () => void }) {
  const { theme, mode } = useLook();
  const c = paletteFor(theme, mode);
  const on = palFor(theme, mode);
  const cols: FirstCols = useMemo(() => ({
    hero: ICON, on, page: c.bg, hole: HOLE[mode], shadow: mix(c.bg, mode === "light" ? on.body : "#FFFFFF", mode === "light" ? 0.15 : 0.13),
  }), [on, c.bg, mode]);
  const q = home.k / 0.42;
  // the ring stage's box, in screen dp (it holds the ring's whole flight and him)
  const bx = Math.min(home.x, from.x) - 115 * q, bw = Math.abs(home.x - from.x) + 230 * q;
  const by = home.y - 245 * q, bh = Math.max(home.y, from.y - 113 * q) + 45 * q - by;

  const frame = useDerivedValue(() => firstScene(stage.intro.get(), from, home, h, cols));
  // him on the splash, dropping away; he starts from wherever the waiting left him
  const fall = useDerivedValue(() => {
    const f = frame.get(), t = stage.intro.get();
    if (!f.fall.on) return { y: 0, body: "", shade: "", shadow: "", eyes: "", ringLow: "", ringTop: "", mark: "", markO: 0 };
    // only when the waiting had already moved him
    const moved = frozen.get() > HOLD, w0 = waiting(moved ? frozen.get() : 0);
    const s: Pose = moved && t < 0.2 ? between(w0.s, f.fall.s, ramp(t, 0, 0.2)) : { ...f.fall.s };
    s.hat = f.fall.s.hat;
    const g = figure(s);
    const markO = 1 - ramp(t, 0, 0.12);
    return {
      y: f.fall.y, body: toPath(g.body), shade: toPath(g.shade), shadow: toPath(g.shadow), eyes: toPath(g.eyes), ringLow: toPath(g.ringLow), ringTop: toPath(g.ringTop),
      mark: markO > 0 && w0.scribble > 0.02 ? toPath(marks("thinking", w0.scribble, 0)[0].shape) : "", markO,
    };
  });
  const fallAt = useAnimatedStyle(() => ({ transform: [{ translateX: from.x - 250 * from.k }, { translateY: from.y + fall.get().y - 430 * from.k }] }));
  const fl = (l: FigLayer) => () => { "worklet"; const f = fall.get(); return { d: f[l] as string, fillOpacity: l === "mark" ? f.markO : 1 }; };
  const a0 = useAnimatedProps(fl("mark")), a1 = useAnimatedProps(fl("body")), a2 = useAnimatedProps(fl("shade")), a3 = useAnimatedProps(fl("shadow"));
  const a4 = useAnimatedProps(fl("eyes")), a5 = useAnimatedProps(fl("ringLow")), a6 = useAnimatedProps(fl("ringTop"));

  const backdrop = useAnimatedStyle(() => ({ opacity: frame.get().page >= 1 ? 0 : 1 }));
  const sheet = useAnimatedStyle(() => { const f = frame.get(); return { opacity: f.pageTop < h && f.page < 1 ? 1 : 0, transform: [{ translateY: f.pageTop }] }; });

  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={onSkip} accessible={false}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: splash }, backdrop]} />
      <Animated.View style={[s.at, { width: 500 * from.k, height: 460 * from.k }, fallAt]}>
        <Svg width={500 * from.k} height={460 * from.k} viewBox="0 0 500 460">
          <APath animatedProps={a0} fill={ICON.mark} /><APath animatedProps={a1} fill={ICON.body} /><APath animatedProps={a2} fill={ICON.low} />
          <APath animatedProps={a3} fill={ICON.low} /><APath animatedProps={a4} fill={ICON.eye} /><APath animatedProps={a5} fill={ICON.nowLow} />
          <APath animatedProps={a6} fill={ICON.now} />
        </Svg>
      </Animated.View>
      <Animated.View style={[s.at, { width: w, height: h + 40, backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 }, sheet]} />
      <View style={[s.at, { left: bx, top: by, width: bw, height: bh }]}>
        <Svg width={bw} height={bh} viewBox={`${bx} ${by} ${bw} ${bh}`}>
          {STAGE.map((l) => <StageLayerPath key={l} name={l} frame={frame} />)}
        </Svg>
      </View>
    </Pressable>
  );
}

function StageLayerPath({ name, frame }: { name: (typeof STAGE)[number]; frame: DerivedValue<FirstFrame> }) {
  const props = useAnimatedProps(() => {
    const f = frame.get();
    return { d: f.d[name], ...ink(f.fill[name]), fillOpacity: f.o[name] };
  });
  return <APath animatedProps={props} />;
}

const s = StyleSheet.create({
  at: { position: "absolute", left: 0, top: 0 },
  pane: { overflow: "hidden" },
});
