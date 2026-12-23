import { useLayoutEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector, GestureStateManager, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Svg, { Circle, G, Path, Text as SvgText, TSpan } from "react-native-svg";
import { fmtClock, isClock12 } from "../../engine/time";
import { feel } from "../feel";
import { useTheme } from "../ThemeProvider";
import { onDay } from "../timeText";
import {
  arcPath, BOX, blockPath, gripPaths, handlePoints, HOUR_LABELS, hitTest, HW, LABEL, layoutLabels, moveTo, pointAt, R, rawMinuteAt, snap, span, stepTo, ticksPath, towards, VIEW,
  type DialItem, type DialNote, type End, type Limits,
} from "./geometry";
import { middle } from "./notes";

/*
  The Your day dial: one day's sleep and fixed times on a 24-hour ring (midnight at the top).

  Sleep always has its moon and alarm knobs. A fixed time is tapped first, then its ends drag (quiet grips inside its
  round ends show it), or the whole block drags. Names sit outside the ring, joined to their block by a leader line.
  A block stops at anything booked on any of its days, not only the day on screen; those other days' bookings show as
  dashed ghosts, and the line under the dial says what it stopped at (`onNote`).

  A drag on a handle starts at once; a drag on a block starts after a few pixels, so a tap still picks or drops it.
  Everywhere else the page scrolls as usual. Nothing is saved until the finger lets go.

  Feel: a light tap when a handle is grabbed, a tick for each step (a firmer one on the hour), a bump when the block
  runs into something; letting go is confirmed by the re-plan's own feedback.
*/

export interface DialBlock extends DialItem {
  color: string;
  fg: string;
  /** the name outside the ring (the title when left out) */
  label?: string;
  labelColor?: string;
  /** a dashed outline: booked on another of the picked block's days */
  ghost?: boolean;
  /** booked time that can't be picked here (the grey on the add screen) */
  locked?: boolean;
  /** the part that sits on top of something else, marked outside the ring */
  hot?: { s: number; e: number } | null;
}

const TICKS = ticksPath();
const MOON = "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z";
const ALARM = "M12 9v4l2 2 M5 3 2 6 M22 6l-3-3";
const same = (a: object | null, b: object | null) => JSON.stringify(a) === JSON.stringify(b);
/** Is it still the same thing in the way? (the finger asking for another time doesn't make it a new one) */
const sameHit = (a: DialNote | null, b: DialNote | null) => same(a && { ...a, want: 0 }, b && { ...b, want: 0 });

type Drag =
  | { mode: "end"; item: DialItem; end: End; lim: Limits; s: number; e: number; stopped: boolean; grab: number }
  | { mode: "move"; item: DialItem; lim: Limits; s: number; e: number; off: number; full: number; x0: number; y0: number; on: boolean; at: number };

export function DayDial({ width, items, selected, onSelect, limitsFor, onCommit, onMove, onNote, movable, sleepId = "sleep", center, label }: {
  /** the dial runs the full width of the screen, names included */
  width: number;
  /** sleep (when there is one) first, then the rest; ghosts and grey blocks are drawn but can't be picked */
  items: DialBlock[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** what a block may not cover (on all its days), and how short or long it may be */
  limitsFor: (id: string) => Limits;
  /** a drag ended with a new time */
  onCommit: (id: string, s: number, e: number) => void;
  /** where the block is while a finger drags it; null once it lets go */
  onMove?: (t: { start: number; end: number } | null) => void;
  /** what it ran into during a drag (null while it moves freely); told once more, no longer `held`, when the finger lets go */
  onNote?: (n: DialNote | null, held: boolean) => void;
  /** may this block be dragged whole (once picked)? */
  movable?: (id: string) => boolean;
  /** the block with the moon and alarm knobs, if any */
  sleepId?: string | null;
  center: { top: string; big: string; sub: string };
  label: string;
}) {
  const { c, mode } = useTheme();
  const [draft, setDraft] = useState<{ id: string; s: number; e: number } | null>(null);
  const shown = items.map((it) => (draft && draft.id === it.id ? { ...it, s: draft.s, e: draft.e } : it));
  const real = shown.filter((x) => !x.ghost && !x.locked);
  const sleep = shown.find((x) => x.id === sleepId) ?? null;
  const sel = real.find((x) => x.id === selected) ?? null;
  const knobsOn = !!sleep && (!sel || sel.id === sleep.id);

  const scale = VIEW.w / width, height = width * (VIEW.h / VIEW.w);
  const toBox = (x: number, y: number): [number, number] => [x * scale + VIEW.x, y * scale + VIEW.y];

  // the gesture callbacks run outside React's render, so they read the latest values from here
  const live = useRef({ real, sel, knobsOn, sleep, limitsFor, onCommit, onMove, onSelect, onNote, movable, selected });
  useLayoutEffect(() => { live.current = { real, sel, knobsOn, sleep, limitsFor, onCommit, onMove, onSelect, onNote, movable, selected }; });
  const drag = useRef<Drag | null>(null);
  const note = useRef<DialNote | null>(null);

  const handlesNow = () => {
    const L = live.current;
    if (L.knobsOn && L.sleep) return [{ item: L.sleep, sleepKnobs: true }];
    return L.sel ? [{ item: L.sel, sleepKnobs: false }] : [];
  };
  const say = (n: DialNote | null) => {
    if (same(n, note.current)) return;
    if (n && n.kind !== "fill" && !sameHit(n, note.current)) feel("removed");   // one bump each time it runs into something
    note.current = n;
    live.current.onNote?.(n, true);
  };
  const show = (d: Drag, s: number, e: number, hourAt: number) => {
    if (s === d.s && e === d.e) return;
    feel(hourAt % 60 === 0 ? "hour" : "tick");
    d.s = s; d.e = e;
    setDraft({ id: d.item.id, s, e });
    live.current.onMove?.({ start: s, end: e });
  };

  /** Follow the finger: move the grabbed end, or the whole block, to where it points. */
  const follow = (x: number, y: number, tag: number) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === "move" && !d.on) {
      if (Math.hypot(x - d.x0, y - d.y0) < 6) return;
      d.on = true;
      GestureStateManager.activate(tag);
      feel("light");
    }
    const m = rawMinuteAt(...toBox(x, y));
    if (d.mode === "end") {
      const r = stepTo({ ...d.item, s: d.s, e: d.e }, d.end, snap(m + d.grab), d.lim);
      show(d, r.s, r.e, d.end === "s" ? r.s : r.e);
      if (r.stopped && r.hit) {
        const to = snap(m + d.grab), at = d.end === "s" ? r.s : r.e, asked = at + towards(at, to);
        say({ kind: "stop", hit: r.hit, at, want: onDay(d.end === "s" ? { start: asked, end: r.e } : { start: r.s, end: asked }) });
      } else if (!r.stopped) say(null);
      d.stopped = r.stopped;
    } else {
      const finger = snap(m);
      if (finger === d.at) return;
      d.at = finger;
      const r = moveTo({ ...d.item, s: d.s, e: d.e }, snap(m - d.off), m, d.lim.occ, d.full);
      show(d, r.s, r.e, r.s);
      say(r.note);
    }
  };
  /** The finger let go: save the new time (once), or nothing if it didn't move. */
  const release = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.s !== d.item.s || d.e !== d.item.e) live.current.onCommit(d.item.id, d.s, d.e);
    setDraft(null);
    live.current.onMove?.(null);
    if (note.current) live.current.onNote?.(note.current, false);
  };

  // The drag follows the raw touches; activating it is what stops the page from scrolling under the finger.
  const pan = usePanGesture({
    runOnJS: true,
    manualActivation: true,
    onTouchesDown: (e) => {
      const t = e.allTouches[0], L = live.current;
      if (!t) { GestureStateManager.fail(e.handlerTag); return; }
      const [bx, by] = toBox(t.x, t.y);
      // on a picked block that moves, its middle moves it and only its ends resize (short blocks' handles reach far)
      const m0 = rawMinuteAt(bx, by), pickedIt = L.sel && L.movable?.(L.sel.id) ? L.sel : null;
      const fromEnds = pickedIt ? Math.min(towards(pickedIt.s, m0), towards(m0, pickedIt.e)) * ((Math.PI * 2 * R) / 1440) : -1;
      const onRing = Math.abs(Math.hypot(bx - BOX / 2, by - BOX / 2) - R) < HW + 8;
      const hit = pickedIt && onRing && fromEnds > 9 ? { kind: "block" as const, id: pickedIt.id } : hitTest(bx, by, L.real, handlesNow());
      const item = hit ? L.real.find((x) => x.id === hit.id) : undefined;
      note.current = null;
      if (hit?.kind === "handle" && item) {
        drag.current = { mode: "end", item, end: hit.end, lim: L.limitsFor(item.id), s: item.s, e: item.e, stopped: false, grab: towards(rawMinuteAt(bx, by), hit.end === "s" ? item.s : item.e) };
        GestureStateManager.activate(e.handlerTag);
        if (L.selected !== item.id && item.id !== L.sleep?.id) L.onSelect(item.id);
        feel("light");
        return;
      }
      if (hit?.kind === "block" && item && item.id === L.selected && L.movable?.(item.id)) {
        // wait for the finger to move: a tap on the picked block still drops it
        drag.current = { mode: "move", item, lim: L.limitsFor(item.id), s: item.s, e: item.e, off: towards(item.s, rawMinuteAt(bx, by)), full: span(item.s, item.e), x0: t.x, y0: t.y, on: false, at: -1 };
        return;
      }
      GestureStateManager.fail(e.handlerTag);
    },
    onTouchesMove: (e) => { const t = e.allTouches[0]; if (t) follow(t.x, t.y, e.handlerTag); },
    onTouchesUp: (e) => {
      const d = drag.current;
      if (d?.mode === "move" && !d.on) { drag.current = null; GestureStateManager.fail(e.handlerTag); return; }
      release();
    },
    onTouchesCancel: release,
    onFinalize: release,
  });
  const tap = useTapGesture({
    runOnJS: true,
    onDeactivate: (e) => {
      if (e.canceled) return;
      const [bx, by] = toBox(e.x, e.y);
      const hit = hitTest(bx, by, live.current.real, []);
      const next = hit?.kind === "block" ? (hit.id === live.current.selected ? null : hit.id) : null;
      if (next !== live.current.selected) { feel("light"); live.current.onSelect(next); }
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  const track = mode === "light" ? c.surfaceSunk : c.surfaceTint;
  const knob = mode === "light" ? "#FFFFFF" : c.ink;
  const knobInk = mode === "light" ? c.ink : c.bg;
  const bold = "PlusJakartaSans_700Bold", semi = "PlusJakartaSans_600SemiBold";
  const names = isClock12() ? ["12 AM", "12 PM"] : ["0:00", "12:00"];
  const dimOf = (it: DialBlock) => (sel && sel.id !== it.id && !it.locked && !it.ghost ? 0.4 : 1);
  const labels = layoutLabels(shown.map((it) => ({ id: it.id, s: it.s, e: it.e, text: it.label ?? it.title })));
  const byId = new Map(shown.map((it) => [it.id, it]));
  // the middle, in screen points
  // while a block is dragged, the middle shows its time as it is now
  const live0 = draft ? shown.find((x) => x.id === draft.id) : null;
  const mid = live0 ? middle(live0.title, live0.s, live0.e) : center;
  const cx = (BOX / 2 - VIEW.x) / scale, cy = (BOX / 2 - VIEW.y) / scale, cw = 150 / scale, ch = 104 / scale;

  return (
    <View style={{ width, height, alignSelf: "center" }} accessible accessibilityLabel={label}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <Svg width={width} height={height} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}>
            <Circle cx={BOX / 2} cy={BOX / 2} r={R} fill="none" stroke={track} strokeWidth={HW * 2} />
            <Path d={TICKS.minor} stroke={c.line} strokeWidth={1} strokeLinecap="round" />
            <Path d={TICKS.hour} stroke={c.lineStrong} strokeWidth={1.6} strokeLinecap="round" />
            {HOUR_LABELS.map((h, i) => (
              <SvgText key={h.m} x={h.x} y={h.y + 4} fill={c.ink3} fontSize={12} fontFamily={bold} textAnchor="middle">{names[i]}</SvgText>
            ))}
            {shown.filter((x) => x.ghost).map((it) => (
              <Path key={it.id} d={arcPath(it.s, it.e)} fill="none" stroke={c.lineStrong} strokeWidth={HW * 2 - 6} strokeDasharray="4 5" />
            ))}
            {shown.filter((x) => !x.ghost).map((it) => (
              <G key={it.id} opacity={dimOf(it)}>
                <Path d={blockPath(it.s, it.e)} fill={it.color} />
                {it.hot && <Path d={arcPath(it.hot.s, it.hot.e, R + HW + 5)} fill="none" stroke={c.accent} strokeWidth={3} strokeLinecap="round" />}
              </G>
            ))}
            {labels.map((l) => {
              const it = byId.get(l.id)!, quiet = it.ghost || it.locked;
              const top = l.y - ((l.lines.length - 1) * LABEL.line) / 2 + LABEL.size * 0.35;
              return (
                <G key={l.id} opacity={dimOf(it) < 1 ? 0.55 : 1}>
                  <Path d={l.leader} fill="none" stroke={c.lineStrong} strokeWidth={1} />
                  <SvgText fill={it.labelColor ?? (quiet ? c.ink3 : c.ink)} fontSize={LABEL.size} fontFamily={quiet ? semi : bold} textAnchor={l.right ? "start" : "end"}>
                    {l.lines.map((line, i) => <TSpan key={i} x={l.x} y={top + i * LABEL.line}>{line}</TSpan>)}
                  </SvgText>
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
          <View pointerEvents="none" style={[s.center, { left: cx - cw / 2, width: cw, top: cy - ch / 2, height: ch }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[s.top, { color: c.ink2 }]}>{mid.top}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[s.big, { color: c.ink }]}>{mid.big}</Text>
            <Text numberOfLines={mid.sub.split("\n").length} adjustsFontSizeToFit style={[s.sub, { color: c.ink2 }]}>{mid.sub}</Text>
          </View>
        </View>
      </GestureDetector>
    </View>
  );
}

/** "10:00 PM to 8:00 AM" style text for the middle and for screen readers. */
export const dialSpan = (s: number, e: number) => `${fmtClock(s)} to ${fmtClock(e % 1440)}`;

const s = StyleSheet.create({
  center: { position: "absolute", alignItems: "center", justifyContent: "center", gap: 1 },
  top: { fontSize: 12, fontFamily: "PlusJakartaSans_600SemiBold" },
  big: { fontSize: 24, lineHeight: 30, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: -0.5 },
  sub: { fontSize: 12, lineHeight: 16, textAlign: "center", fontFamily: "PlusJakartaSans_500Medium" },
});
