import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type HostInstance, type ScrollViewInstance } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { headDrop, headIn, mixHex, sheetLeft } from "../launch/scenes";
import { offerSheet, SLIDE, splashColor, stage } from "../launch/stage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { barAndRing, barHeight } from "./barSize";
import { usePlan } from "../state/store";
import { HaloFace } from "./HaloBubble";
import { HeroArt } from "./HeroArt";
import { snap } from "./motion";
import { useTheme } from "./ThemeProvider";
import { useScreenReader } from "./useScreenReader";
import { radius, space, TOUCH, type } from "./theme";

/*
  A tab screen with the deep teal band and HALO's art on top (Today, You); the light body is lifted over it with round
  corners. Week and Tasks are a TallPage: their name stands big above what can be touched.
  The status bar turns solid once content scrolls under it; `minibar` slides in once the header has scrolled away.
*/
export function Screen({ hero, header, minibar, minibarAfter = 0, scrollRef, children }: {
  hero: "today" | "you"; header: ReactNode; minibar?: ReactNode; minibarAfter?: number; scrollRef?: RefObject<ScrollViewInstance | null>; children?: ReactNode;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [scrolled, setScrolled] = useState(false);
  const [mini, setMini] = useState(false);
  const headH = useRef(0);
  const flat = c.flat;
  const reader = useScreenReader();

  const hide = -(insets.top + 64);   // fully above the screen, status bar included
  const miniStyle = useAnimatedStyle(() => ({ transform: [{ translateY: snap(mini ? 0 : hide) }] }));

  // the opening (Today only): the sheet comes up from below the screen and the header fades in over the splash colour
  const opens = hero === "today";
  const splash = splashColor();
  const rootStyle = useAnimatedStyle(() => {
    const v = stage.slide.get();
    return { backgroundColor: opens && v < SLIDE ? mixHex(splash, c.heroA, headIn(v)) : c.bg };
  });
  const headStyle = useAnimatedStyle(() => {
    const v = opens ? stage.slide.get() : SLIDE;
    return { opacity: headIn(v), transform: [{ translateY: headDrop(v) }] };
  });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: opens ? stage.drop.get() * sheetLeft(stage.slide.get()) : 0 }] }));
  const sheet = useRef<HostInstance>(null);
  useEffect(() => {
    if (!opens) return;
    return offerSheet((done) => { const v = sheet.current; if (!v) { done(null); return; } v.measureInWindow((_x, y, _w, h) => done(h > 0 ? y : null)); });
  }, [opens]);

  return (
    <Animated.View style={[{ flex: 1 }, rootStyle]}>
      <StatusBar style="light" />
      <ScrollView
        ref={scrollRef}
        // A screen reader scrolls only until something is on the page and doesn't see what lies over it. So then nothing does:
        // the page starts under the status bar, has no slim bar on top, and ends above the bottom bar.
        style={reader && { marginTop: insets.top, marginBottom: barAndRing(insets.bottom) }}
        contentContainerStyle={{ flexGrow: 1 }}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          setScrolled(y > 4);
          // HALO's bubble points at the face only while the face is in view
          if (hero === "today" && y > 48 !== usePlan.getState().todayScrolled) usePlan.getState().setTodayScrolled(y > 48);
          if (minibar) setMini(y > Math.max(40, headH.current - minibarAfter));
        }}
      >
        <Animated.View
          onLayout={(e) => { headH.current = e.nativeEvent.layout.height; }}
          style={[s.header, { paddingTop: (reader ? 0 : insets.top) + space[3] }, // pitch black: the header has no visible edge, so the room for the lifted body would be an empty gap
          { paddingBottom: c.heroA === c.bg ? 26 : hero === "you" ? 40 + 26 : 34 + 26 }, opens && headStyle]}
        >
          <HeroBackground flat={flat} />
          {hero === "today" && <HeroArt />}
          {hero === "you" && <HeroArt wide width={width} />}
          {header}
        </Animated.View>
        <Animated.View ref={sheet} collapsable={false} style={[s.body, { backgroundColor: c.bg, paddingBottom: (reader ? 0 : barHeight(insets.bottom)) + space[4] }, s.lifted, opens && sheetStyle]}>
          {children}
        </Animated.View>
      </ScrollView>

      {/* the status bar area turns solid once something scrolls under it */}
      <View pointerEvents="none" style={[s.statusFill, { height: insets.top, backgroundColor: c.heroA, opacity: scrolled || reader ? 1 : 0 }]} />
      {minibar && !reader && (
        <Animated.View style={[s.mini, { top: insets.top, backgroundColor: c.heroA }, miniStyle]} pointerEvents={mini ? "auto" : "none"}>
          {minibar}
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** The header band: a deep teal gradient with a soft mint glow top-right (light); flat teal in the dark modes. */
function HeroBackground({ flat }: { flat: boolean }) {
  const { c } = useTheme();
  if (flat) return <View style={[StyleSheet.absoluteFill, { backgroundColor: c.heroA }]} />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={[c.heroA, c.heroB]} style={StyleSheet.absoluteFill} />
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="heroglow" cx="100%" cy="0%" rx="130%" ry="70%">
            <Stop offset="0" stopColor={c.mascot} stopOpacity={0.2} />
            <Stop offset="0.55" stopColor={c.mascot} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#heroglow)" />
      </Svg>
    </View>
  );
}

/** Kicker + big title, with HALO's face on the right. */
export function ScreenTitle({ kicker, title, onHero, face, onFaceLongPress, onFacePress }: {
  kicker?: string; title: string; onHero?: boolean; face?: boolean; onFaceLongPress?: () => void; onFacePress?: () => void;
}) {
  const { c } = useTheme();
  return (
    <View style={s.head}>
      <View style={{ flex: 1 }}>
        {kicker && <Text style={[s.kicker, { color: onHero ? c.onHero2 : c.ink3 }]}>{kicker}</Text>}
        <Text accessibilityRole="header" style={[s.title, { color: onHero ? c.onHero : c.ink }]}>{title}</Text>
      </View>
      {face && <HaloFace onHero={onHero} onLongPress={onFaceLongPress} onPress={onFacePress} />}
    </View>
  );
}

/** Empty state for the plain screens: what the screen is for and one action. */
export function EmptyCard({ title, body, action }: { title: string; body: string; action: string }) {
  const { c } = useTheme();
  return (
    <View style={[s.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <Text style={[type.heading, { color: c.ink }]}>{title}</Text>
      <Text style={[type.body, { color: c.ink2, marginTop: space[1] }]}>{body}</Text>
      <Pressable accessibilityRole="button" onPress={() => router.push("/add")} style={({ pressed }) => [s.btn, { backgroundColor: pressed ? c.primaryPress : c.primary }]}>
        <Text style={[type.subhead, { color: c.onPrimary }]}>{action}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: space.screen, paddingBottom: space[5], overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: space[3], paddingTop: 8, paddingBottom: 4 },
  kicker: { fontSize: 12, lineHeight: 16, fontFamily: "PlusJakartaSans_600SemiBold" },
  title: { fontSize: 28, lineHeight: 34, fontFamily: "PlusJakartaSans_800ExtraBold", letterSpacing: -0.4 },
  face: { width: 48, height: 48, alignItems: "center", justifyContent: "center", marginRight: -4 },
  body: { flex: 1, paddingHorizontal: space.screen, paddingTop: space[5], gap: space[4] },
  lifted: { marginTop: -26, borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  statusFill: { position: "absolute", top: 0, left: 0, right: 0 },
  mini: { position: "absolute", left: 0, right: 0, height: 56, overflow: "hidden" },
  card: { borderRadius: radius.lg, padding: space[5], borderWidth: StyleSheet.hairlineWidth },
  btn: { marginTop: space[4], minHeight: TOUCH, borderRadius: radius.full, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: space[6] },
});
