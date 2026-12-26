import { Clock } from "lucide-react-native";
import { useId, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import * as copy from "../../copy";
import { fmtClock, isClock12 } from "../../engine/time";
import { feel } from "../feel";
import { useTheme } from "../ThemeProvider";
import { TimeInput, useAfterTyping } from "../TimeInput";
import { radius, TOUCH } from "../theme";
import { placeOf, pointed, xy, type Hand } from "./face";
import { Popup } from "./Popup";

const two = (n: number) => String(n).padStart(2, "0");
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

/** A clock to pick a time on: the hour first, then the minutes; a tap or a drag. It can be typed too. `refuse`: why a time can't be, or null. */
export function PickTime({ title, value, refuse, onPick, onClose }: { title: string; value: number; refuse?: (min: number) => string | null; onPick: (min: number) => void; onClose: () => void }) {
  const { c } = useTheme();
  const id = useId();
  const h12 = isClock12();
  const [v, setV] = useState(value % 1440);
  const [hand, setHand] = useState<Hand>("hour");
  const [typing, setTyping] = useState(false);
  const { width } = useWindowDimensions();
  const size = Math.min(264, width - 40 - 36);
  const hour = Math.floor(v / 60), min = v % 60, pm = v >= 720;
  const problem = refuse?.(v) ?? null;
  const ok = useAfterTyping(() => { if (problem) { feel("light"); return; } onPick(v); onClose(); });

  // ---- the finger on the face
  const from = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const point = (e: GestureResponderEvent, first: boolean) => {
    const { locationX: x, locationY: y } = e.nativeEvent;
    if (first) from.current = { x, y, moved: false };
    const f = from.current;
    if (!f) return;
    if (!f.moved && Math.hypot(x - f.x, y - f.y) > 8) f.moved = true;
    const n = pointed(hand, x, y, size, { value: v, h12, tap: !f.moved });
    const next = hand === "hour" ? n * 60 + min : hour * 60 + n;
    if (next !== v) { feel("tick"); setV(next); }
  };
  const up = () => { from.current = null; if (hand === "hour") setHand("minute"); };
  const step = (by: number) => setV((x) => (hand === "hour" ? (x + by * 60 + 1440) % 1440 : Math.floor(x / 60) * 60 + ((x % 60) + by * 5 + 60) % 60));

  const at = placeOf(hand, hand === "hour" ? hour : min, h12), tipAt = xy(at.turn, at.out, size);
  const numbers = hand === "minute" ? MINUTES : h12 ? Array.from({ length: 12 }, (_, i) => i) : Array.from({ length: 24 }, (_, i) => i);
  const name = (n: number) => (hand === "minute" || (!h12 && n === 0) ? two(n) : h12 ? String(n % 12 || 12) : String(n));
  const chosen = (n: number) => (hand === "minute" ? n === min : h12 ? n % 12 === hour % 12 : n === hour);
  const big = (which: Hand, text: string) => (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: hand === which }} accessibilityLabel={`${which === "hour" ? copy.pick.hour : copy.pick.minute}, ${text}`} onPress={() => { feel("light"); setHand(which); }}
      style={[s.big, { backgroundColor: hand === which ? c.primarySoft : c.surfaceSunk }]}>
      <Text maxFontSizeMultiplier={1.15} style={[s.bigTxt, { color: hand === which ? c.onPrimarySoft : c.ink }]}>{text}</Text>
    </Pressable>
  );
  const half = (on: boolean, text: string) => (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on === pm }} onPress={() => { feel("light"); if (on !== pm) setV((v + 720) % 1440); }} style={[s.half, on === pm && { backgroundColor: c.primary }]}>
      <Text maxFontSizeMultiplier={1.2} style={[s.halfTxt, { color: on === pm ? c.onPrimary : c.ink2 }]}>{text}</Text>
    </Pressable>
  );

  return (
    <Popup title={title} typing={typing} toolIcon={Clock} typeLabel={copy.pick.typeTime} toolLabel={copy.pick.showClock} onTyping={setTyping} problem={problem} ready={!problem} onOk={ok} onClose={onClose}>
      {typing ? (
        <View style={s.typed}><TimeInput large label={title} labelId={id} value={v} onTime={(m) => setV(m % 1440)} /></View>
      ) : (
        <>
          <View style={s.head}>
            {big("hour", h12 ? String(hour % 12 || 12) : two(hour))}
            <Text maxFontSizeMultiplier={1.15} style={[s.colon, { color: c.ink }]}>:</Text>
            {big("minute", two(min))}
            {h12 && <View style={[s.halves, { backgroundColor: c.surfaceSunk }]}>{half(false, "AM")}{half(true, "PM")}</View>}
          </View>
          <View accessible accessibilityRole="adjustable" accessibilityLabel={hand === "hour" ? copy.pick.hour : copy.pick.minute} accessibilityValue={{ text: fmtClock(v) }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)} testID="clock-face"
            onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
            onResponderGrant={(e) => point(e, true)} onResponderMove={(e) => point(e, false)} onResponderRelease={up} onResponderTerminate={() => { from.current = null; }}
            style={[s.face, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceSunk }]}>
            {/* the numbers don't take the touch: where the finger is counts from the corner of the face */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={size} height={size}>
                <Line x1={size / 2} y1={size / 2} x2={tipAt.x} y2={tipAt.y} stroke={c.primary} strokeWidth={2} />
                <Circle cx={size / 2} cy={size / 2} r={4} fill={c.primary} />
                <Circle cx={tipAt.x} cy={tipAt.y} r={19} fill={c.primary} />
                {hand === "minute" && min % 5 !== 0 && <Circle cx={tipAt.x} cy={tipAt.y} r={2.5} fill={c.onPrimary} />}
              </Svg>
              {numbers.map((n) => {
                const p = placeOf(hand, n, h12), q = xy(p.turn, p.out, size), inner = p.out < 0.7;
                return <View key={n} style={[s.num, { left: q.x - 20, top: q.y - 20 }]}><Text maxFontSizeMultiplier={1.1} style={[s.numTxt, inner && s.innerTxt, { color: chosen(n) ? c.onPrimary : inner ? c.ink2 : c.ink }]}>{name(n)}</Text></View>;
              })}
            </View>
          </View>
        </>
      )}
    </Popup>
  );
}

const X = "PlusJakartaSans_800ExtraBold";
const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10 },
  big: { minWidth: 82, height: 68, paddingHorizontal: 8, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  bigTxt: { fontSize: 42, lineHeight: 52, includeFontPadding: false, fontFamily: X, fontVariant: ["tabular-nums"] },
  colon: { fontSize: 38, lineHeight: 48, includeFontPadding: false, fontFamily: X },
  halves: { marginLeft: 6, borderRadius: radius.md, overflow: "hidden" },
  half: { width: 52, height: 34, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  halfTxt: { fontSize: 14, fontFamily: "PlusJakartaSans_700Bold" },
  face: { alignSelf: "center", marginTop: 18, marginBottom: 8 },
  num: { position: "absolute", width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  numTxt: { fontSize: 16, includeFontPadding: false, fontFamily: "PlusJakartaSans_700Bold", fontVariant: ["tabular-nums"] },
  innerTxt: { fontSize: 13 },
  typed: { flexDirection: "row", minHeight: TOUCH, marginTop: 14, marginBottom: 6 },
});
