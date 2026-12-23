import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

/*
  The top of a tall phone is for looking, the rest is for touching: a thumb doesn't reach further (Samsung's One UI rule).
  So the upper part of a page belongs to one thing, big and in the middle of it: the page's name (TallPage) or what HALO
  asks (TallTitle). What can be touched starts under that, on the same line on every page: this far down the screen.
*/
const START = 0.4;
export const startLine = (height: number) => Math.round(height * START);

/** The tall sheets cover this much of the screen under the status bar (sheetAllowedDetents in app/_layout). */
export const SHEET = 0.92;
export const sheetTop = (height: number, statusBar: number) => height - (height - statusBar) * SHEET;

/** How far down a page's controls wait: until the field is near the middle, and never lower than the page has room for. */
export const waitsAt = (height: number, { top, lead, pad }: { top: number; lead: number; pad: number }, is: { view: number; y: number; h: number }) =>
  Math.max(0, Math.min(is.view - is.y - is.h - pad, startLine(height) - top - is.y - lead));

/** A question of two lines, the line under it, and some air. */
const ENOUGH = 140;

/**
 * The same for a page with a field: its controls wait near the middle until the keyboard opens, with the question big in
 * the room above them. Then they move up, clear of the keyboard, and the question goes to its place beside HALO. They come
 * down again when it closes. What opens in them stays in view: they move up for that too.
 */
export function useNearMiddle({ top, lead, pad, first, typing: opens }: {
  /** where the scrolling part starts on the screen */ top: number;
  /** from the first of the controls to the field itself */ lead: number;
  /** the page's padding under them */ pad: number;
  /** what they measure on most phones, so they stand in the right place from the first frame */ first: { view: number; y: number; h: number };
  /** the keyboard opens with the page */ typing: boolean;
}) {
  const { height } = useWindowDimensions();
  const [typing, setTyping] = useState(opens && Platform.OS !== "web");
  const [is, setIs] = useState(first);
  const measured = useRef({ view: false, block: false });
  const drop = typing ? 0 : waitsAt(height, { top, lead, pad }, is);
  const room = is.y + drop, titled = !typing && room >= ENOUGH;

  useEffect(() => {
    if (Platform.OS === "web") return;   // no keyboard comes over the page
    let t: ReturnType<typeof setTimeout>;
    const up = Keyboard.addListener("keyboardDidShow", () => { clearTimeout(t); setTyping(true); });
    // a moment later: going from letters to digits can close and open the keyboard as well
    const down = Keyboard.addListener("keyboardDidHide", () => { clearTimeout(t); t = setTimeout(() => { if (!Keyboard.isVisible()) setTyping(false); }, 120); });
    return () => { clearTimeout(t); up.remove(); down.remove(); };
  }, []);

  const y = useSharedValue(drop), mid = useSharedValue(titled ? 1 : 0);
  useEffect(() => {
    // Android tells of the keyboard as it starts to move, so both move together
    const settled = measured.current.view && measured.current.block, to = titled ? 1 : 0;
    const move = { duration: 260, easing: Easing.bezier(0.23, 1, 0.32, 1), reduceMotion: ReduceMotion.System };
    y.set(settled ? withTiming(drop, move) : drop);
    mid.set(settled ? withTiming(to, move) : to);
  }, [drop, titled, y, mid]);

  const controls = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  // the big question goes half as far as the controls, and is gone before they reach it
  const title = useAnimatedStyle(() => ({ opacity: Math.max(0, mid.get() * 2 - 1), transform: [{ translateY: (y.get() - drop) / 2 }] }));
  const beside = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - mid.get() * 2) }));
  const onView = (e: LayoutChangeEvent) => {
    const view = e.nativeEvent.layout.height;
    measured.current.view = true;
    setIs((was) => (was.view === view ? was : { ...was, view }));
  };
  const onBlock = (e: LayoutChangeEvent) => {
    const { y: at, height: h } = e.nativeEvent.layout;
    measured.current.block = true;
    setIs((was) => (was.y === at && was.h === h ? was : { ...was, y: at, h }));
  };
  return { typing, titled, room, mid, controls, title, beside, onView, onBlock };
}
