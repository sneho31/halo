import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, GestureStateManager, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Svg, { Circle, Defs, G, Path, Text as SvgText, TextPath } from "react-native-svg";
import { fmtClock, isClock12 } from "../../engine/time";
import { feel } from "../feel";
import { useTheme } from "../ThemeProvider";
import {
  BOX, blockPath, GRIP_ROOM, gripPaths, handlePoints, HOUR_LABELS, hitTest, HW, labelPath, pointAt, R, rawMinuteAt, readsBackwards, snap, span, stepTo, ticksPath, towards,
  type DialItem, type End, type Limits,
} from "./geometry";

/*
  The Your day dial: one day's sleep and fixed times on a 24-hour ring (midnight at the top).

  Sleep always has its moon and alarm knobs. A fixed time is tapped first, then its ends drag (quiet grips inside its
  round ends show it). A drag starts only on a handle, so everywhere else the page scrolls as usual. Blocks move in
  15-minute steps and stop at their neighbours, and nothing is saved until the finger lets go.

  Feel: a light tap when a handle is grabbed, a tick for each step (a firmer one on the hour), a bump when the block
  runs into something; letting go is confirmed by the re-plan's own feedback.
*/

export interface DialBlock extends DialItem { color: string; fg: string }

const TICKS = ticksPath();
/** the four hour labels, in the clock the user chose */
const hourNames = () => (isClock12() ? ["12 AM", "6 AM", "12 PM", "6 PM"] : ["0:00", "6:00", "12:00", "18:00"]);
const MOON = "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z";
const ALARM = "M12 9v4l2 2 M5 3 2 6 M22 6l-3-3";

export function DayDial({ size, items, selected, onSelect, limitsFor, onCommit, center, label }: {
  size: number;
  /** sleep first, then the day's fixed times */
  items: DialBlock[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** what a block may not cover, and how short or long it may be */
  limitsFor: (id: string) => Limits;
  /** a drag ended with a new time */
  onCommit: (id: string, s: number, e: number) => void;
  center: { top: string; big: string; sub: string };
  label: string;
}) {
  const { c, mode } = useTheme();
  const [draft, setDraft] = useState<{ id: string; s: number; e: number } | null>(null);
  const shown = items.map((it) => (draft && draft.id === it.id ? { ...it, s: draft.s, e: draft.e } : it));
  const sleep = shown[0];
  const sel = shown.find((x) => x.id === selected) ?? null;
  const knobsOn = !sel || sel.id === sleep?.id;

  // the gesture callbacks run outside React's render, so they read the latest values from here
  const live = useRef({ shown, sel, knobsOn, sleep, limitsFor, onCommit, onSelect, selected });
  live.current = { shown, sel, knobsOn, sleep, limitsFor, onCommit, onSelect, selected };
  /** grab: how far the grabbed end is from where the finger first landed, so the knob stays under the finger */
  const drag = useRef<{ item: DialItem; end: End; lim: Limits; s: number; e: number; stopped: boolean; grab: number } | null>(null);
  const scale = BOX / size;

  const handlesNow = () => {
    const L = live.current;
    if (L.knobsOn && L.sleep) return [{ item: L.sleep, sleepKnobs: true }];
    return L.sel ? [{ item: L.sel, sleepKnobs: false }] : [];
  };

  /** Follow the finger: move the grabbed end to the minute it points at, one step at a time. */
  const follow = (x: number, y: number) => {
    const d = drag.current;
    if (!d) return;
    const r = stepTo({ ...d.item, s: d.s, e: d.e }, d.end, snap(rawMinuteAt(x * scale, y * scale) + d.grab), d.lim);
    const moved = r.s !== d.s || r.e !== d.e;
    if (moved) {
      const m = d.end === "s" ? r.s : r.e;
      feel(m % 60 === 0 ? "hour" : "tick");
      d.s = r.s; d.e = r.e;
      setDraft({ id: d.item.id, s: r.s, e: r.e });
    }
    // one bump each time it runs into something, not a buzz for as long as the finger pushes
    if (r.stopped && !d.stopped) feel("removed");
    d.stopped = r.stopped;
  };
  /** The finger let go: save the new time (once), or nothing if it didn't move. */
  const release = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.s !== d.item.s || d.e !== d.item.e) live.current.onCommit(d.item.id, d.s, d.e);
    setDraft(null);
  };

  // The drag follows the raw touches (they arrive on every platform once the gesture is ours); activating it is what
  // stops the page from scrolling under the finger.
  const pan = usePanGesture({
    runOnJS: true,
    manualActivation: true,
    onTouchesDown: (e) => {
      const t = e.allTouches[0];
      const hit = t ? hitTest(t.x * scale, t.y * scale, live.current.shown, handlesNow()) : null;
      const item = hit?.kind === "handle" ? live.current.shown.find((x) => x.id === hit.id) : undefined;
      if (!hit || hit.kind !== "handle" || !item) { GestureStateManager.fail(e.handlerTag); return; }
      drag.current = { item, end: hit.end, lim: live.current.limitsFor(item.id), s: item.s, e: item.e, stopped: false, grab: towards(rawMinuteAt(t.x * scale, t.y * scale), hit.end === "s" ? item.s : item.e) };
      GestureStateManager.activate(e.handlerTag);
      if (live.current.selected !== item.id && item.id !== live.current.sleep?.id) live.current.onSelect(item.id);
      feel("light");
    },
    onTouchesMove: (e) => { const t = e.allTouches[0]; if (t) follow(t.x, t.y); },
    onTouchesUp: release,
    onTouchesCancel: release,
    onFinalize: release,
  });
  const tap = useTapGesture({
    runOnJS: true,
    onDeactivate: (e) => {
      if (e.canceled) return;
      const hit = hitTest(e.x * scale, e.y * scale, live.current.shown, []);
      const next = hit?.kind === "block" ? (hit.id === live.current.selected ? null : hit.id) : null;
      if (next !== live.current.selected) { feel("light"); live.current.onSelect(next); }
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  const track = mode === "light" ? c.surfaceSunk : c.surfaceTint;
  const knob = mode === "light" ? "#FFFFFF" : c.ink;
  const knobInk = mode === "light" ? c.ink : c.bg;
  const font = "PlusJakartaSans_700Bold";
  const names = hourNames();

  return (
    <View style={{ width: size, height: size, alignSelf: "center" }} accessible accessibilityLabel={label}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <Svg width={size} height={size} viewBox={`0 0 ${BOX} ${BOX}`}>
            <Defs>
              {HOUR_LABELS.map((h) => <Path key={h.m} id={`dial-h${h.m}`} d={h.d} />)}
              {shown.map((it) => <Path key={`${it.id}-${it.s}-${it.e}`} id={`dial-l${it.id}-${it.s}-${it.e}`} d={labelPath(it.s, it.e, R, 11, readsBackwards(it.s, it.e))} />)}
            </Defs>
            <Circle cx={BOX / 2} cy={BOX / 2} r={R} fill="none" stroke={track} strokeWidth={HW * 2} />
            <Path d={TICKS.minor} stroke={c.line} strokeWidth={1} strokeLinecap="round" />
            <Path d={TICKS.hour} stroke={c.lineStrong} strokeWidth={1.6} strokeLinecap="round" />
            {HOUR_LABELS.map((h, i) => (
              <SvgText key={h.m} fill={c.ink3} fontSize={9} fontFamily={font} textAnchor="middle">
                <TextPath href={`#dial-h${h.m}`} startOffset="50%">{names[i]}</TextPath>
              </SvgText>
            ))}
            {shown.map((it) => {
              const dim = sel && sel.id !== it.id ? 0.4 : 1;
              // the name only when it fits, and clear of the grips when the block is picked
              const gripsOn = sel?.id === it.id && it.id !== sleep?.id && gripPaths(it.s, it.e)[0] !== "";
              const arc = (span(it.s, it.e) / 1440) * Math.PI * 2 * R;
              const room = arc - (gripsOn ? GRIP_ROOM * 2 + 2 : 16);
              const fitsLabel = room >= 14 + it.title.length * 6.6;
              // too short to curve: a small straight name in the middle, if it fits between the ends
              const flatSize = gripsOn ? 8.5 : 9.5;
              const flat = !fitsLabel && room >= it.title.length * flatSize * 0.55;
              const [fx, fy] = pointAt(it.s + span(it.s, it.e) / 2, R);
              return (
                <G key={it.id} opacity={dim}>
                  <Path d={blockPath(it.s, it.e)} fill={it.color} />
                  {fitsLabel && (
                    <SvgText key={`${it.s}-${it.e}`} fill={it.fg} fontSize={11} fontFamily={font} textAnchor="middle">
                      <TextPath href={`#dial-l${it.id}-${it.s}-${it.e}`} startOffset="50%">{it.title}</TextPath>
                    </SvgText>
                  )}
                  {flat && (
                    <SvgText x={fx} y={fy + flatSize * 0.35} fill={it.fg} fontSize={flatSize} fontFamily={font} textAnchor="middle">{it.title}</SvgText>
                  )}
                </G>
              );
            })}
            {sel && sel.id !== sleep?.id && gripPaths(sel.s, sel.e).map((d, i) => d ? (
              <Path key={i} d={d} fill="none" stroke={sel.fg} strokeOpacity={0.85} strokeWidth={2.2} strokeLinecap="round" />
            ) : null)}
            {knobsOn && sleep && handlePoints(sleep, true).map((h) => {
              const [x, y] = pointAt(h.m, R);
              return (
                <G key={h.end}>
                  <Circle cx={x} cy={y} r={15} fill={knob} stroke={sel ? c.ink : sleep.color} strokeWidth={2} />
                  <G transform={`translate(${x - 8.4} ${y - 8.4}) scale(0.7)`}>
                    {h.end === "s"
                      ? <Path d={MOON} fill="none" stroke={knobInk} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
                      : <><Circle cx={12} cy={13} r={8} fill="none" stroke={knobInk} strokeWidth={2.4} /><Path d={ALARM} fill="none" stroke={knobInk} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /></>}
                  </G>
                </G>
              );
            })}
          </Svg>
          <View pointerEvents="none" style={[s.center, { left: size * 0.22, right: size * 0.22, top: size * 0.3, bottom: size * 0.3 }]}>
            <Text numberOfLines={1} style={[s.top, { color: c.ink2 }]}>{center.top}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[s.big, { color: c.ink }]}>{center.big}</Text>
            <Text numberOfLines={1} style={[s.sub, { color: c.ink2 }]}>{center.sub}</Text>
          </View>
        </View>
      </GestureDetector>
    </View>
  );
}

/** "10:00 PM to 8:00 AM" style text for the middle and for screen readers. */
export const dialSpan = (s: number, e: number) => `${fmtClock(s)} to ${fmtClock(e % 1440)}`;

const s = StyleSheet.create({
  center: { position: "absolute", alignItems: "center", justifyContent: "center", gap: 2 },
  top: { fontSize: 12.5, fontFamily: "PlusJakartaSans_600SemiBold" },
  big: { fontSize: 26, lineHeight: 32, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: -0.5 },
  sub: { fontSize: 13, fontFamily: "PlusJakartaSans_500Medium" },
});
