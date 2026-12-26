import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Keyboard, Platform, View, type ScrollViewProps } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue, type SharedValue } from "react-native-reanimated";

interface Field { measureInWindow: (done: (x: number, y: number, width: number, height: number) => void) => void }
const KeepAbove = createContext<(field: Field) => void>(() => {});
/** For a field low on a page: call it when the field gets the keyboard, and the page scrolls it above it. */
export const useKeepAbove = () => useContext(KeepAbove);

/** What stays in view under the field: the line that says why something wasn't possible, or the next row. */
const UNDER = 64;

/**
 * A page or sheet with fields low on it. On Android neither gets shorter for the keyboard, so this leaves room for it at
 * the end and brings the field that asked for it (useKeepAbove) into view.
 */
export function KeyboardScroll({ children, settle = 60, scroller, offset, fold = 0, folded, ...rest }: Omit<ScrollViewProps, "onScroll"> & {
  /** when to look where that field is, in ms: later on a page that moves by itself as the keyboard opens */ settle?: number;
  /** to scroll it from the page */ scroller?: RefObject<ComponentRef<typeof Animated.ScrollView> | null>;
  /** follows how far it is scrolled, for a header that folds with it (TallPage) */ offset?: SharedValue<number>;
  /** how far it scrolls until that header is folded: it never stops halfway */ fold?: number;
  /** that header starts folded */ folded?: boolean;
}) {
  const mine = useRef<ComponentRef<typeof Animated.ScrollView>>(null), list = scroller ?? mine;
  const own = useSharedValue(0);
  const at = offset ?? own;                     // how far it is scrolled
  const edge = useRef<number | null>(null);     // the keyboard's upper edge, while it is open
  const field = useRef<Field | null>(null);
  const [room, setRoom] = useState(0);
  const onScroll = useAnimatedScrollHandler((e) => { at.set(e.contentOffset.y); });

  const show = () => field.current?.measureInWindow((_x, y, _w, h) => {
    if (edge.current == null) return;
    const hidden = y + h + UNDER - edge.current;
    if (hidden > 0) list.current?.scrollTo({ y: Math.max(at.get() + hidden, fold), animated: true });
  });
  const keep = (f: Field) => { field.current = f; show(); };   // the keyboard may be open already, for another field

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const opens = Keyboard.addListener("keyboardDidShow", (e) => { edge.current = e.endCoordinates.screenY; setRoom(e.endCoordinates.height + 48); });
    const closes = Keyboard.addListener("keyboardDidHide", () => { edge.current = null; field.current = null; setRoom(0); });
    return () => { opens.remove(); closes.remove(); };
  }, []);
  // the room has to be there before the page can scroll into it
  useEffect(() => { if (!room) return; const t = setTimeout(show, settle); return () => clearTimeout(t); }, [room, settle]);   // eslint-disable-line react-hooks/exhaustive-deps

  // let go halfway: the header opens or folds, whichever is nearer. A flick goes on through it.
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  const land = (y: number) => { if (y > 0 && y < fold) list.current?.scrollTo({ y: y < fold / 2 ? 0 : fold, animated: true }); };
  const held = () => clearTimeout(wait.current);
  // a browser starts at the top whatever contentOffset says
  useEffect(() => { if (Platform.OS === "web" && folded) list.current?.scrollTo({ y: fold, animated: false }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <KeepAbove.Provider value={keep}>
      <Animated.ScrollView ref={list} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={onScroll}
        {...(fold > 0 && {
          contentOffset: { x: 0, y: folded ? fold : 0 },
          onScrollBeginDrag: held, onMomentumScrollBegin: held,
          onScrollEndDrag: (e) => { const y = e.nativeEvent.contentOffset.y; held(); wait.current = setTimeout(() => land(y), 60); },
          onMomentumScrollEnd: (e) => land(e.nativeEvent.contentOffset.y),
        } satisfies ScrollViewProps)}
        {...rest}>
        {children}
        {room > 0 && <View style={{ height: room }} />}
      </Animated.ScrollView>
    </KeepAbove.Provider>
  );
}
