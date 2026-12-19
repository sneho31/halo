import {
  PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, useFonts,
} from "@expo-google-fonts/plus-jakarta-sans";
import { router, Stack, type ErrorBoundaryProps } from "expo-router";
import * as copy from "../copy";
import { SystemError } from "../ui/SystemError";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { getDb, initDb } from "../db/client";
import { hideLive, liveSupported, showLive } from "../../modules/halo-live";
import { runState } from "../engine/focusRun";
import { appNow } from "../state/clock";
import { seedDemo } from "../state/demo";
import { livePayload, onLiveAct, takeLiveAct, type LiveAct } from "../state/live";
import { HaloBubble } from "../ui/HaloBubble";
import { onReminderResponse, setupNotifications } from "../state/notify";
import { usePlan } from "../state/store";
import { ThemeProvider, useTheme } from "../ui/ThemeProvider";

SplashScreen.preventAutoHideAsync();

/** Open the database, load the plan, keep the clock fresh, and reload when the app comes back (it may be a new day). */
function usePlanLifecycle(): { ready: boolean; failed: boolean; retry: () => void } {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let sub: { remove: () => void } | undefined;
    initDb().then(() => {
      const { load, tick } = usePlan.getState();
      // development only: open the web preview with ?demo=1 to fill in a realistic week
      if (__DEV__ && typeof window !== "undefined" && window.location?.search?.includes("demo=1")) seedDemo(getDb(), appNow());
      load();
      setReady(true);
      timer = setInterval(tick, 30_000);
      sub = AppState.addEventListener("change", (st) => { if (st === "active") load(); });
    }).catch((e) => {
      console.error("Could not open the database", e);   // never leave the user on the splash screen: say so, offer Try again
      setFailed(true);
      setReady(true);
    });
    return () => { if (timer) clearInterval(timer); sub?.remove(); };
  }, [attempt]);
  return { ready, failed, retry: () => { setFailed(false); setReady(false); setAttempt((n) => n + 1); } };
}

/** Any screen that crashes shows this instead of a blank or a red box (Blueprint 5.7, M4). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => { console.error("Screen error", error); }, [error]);
  return (
    <SafeAreaProvider>
      <SystemError title={copy.errors.screenTitle} body={copy.errors.screenBody} action={copy.errors.tryAgain} onAction={() => { void retry(); }}
        second={copy.errors.toToday} onSecond={() => router.replace("/today")} />
    </SafeAreaProvider>
  );
}

/** A tap on a reminder, or one of its buttons, including the one that opened the app. */
function useReminderTaps(done: boolean) {
  useEffect(() => {
    if (!done) return;
    void setupNotifications();
    return onReminderResponse((r) => {
      usePlan.getState().fromReminder(r);
      if (r.kind === "checkin") router.push("/checkin");
      else if (r.kind === "focus" || r.action === "start") { if (usePlan.getState().focusRun) router.push("/focus"); }
      else if (r.taskId && r.action === "open") router.push({ pathname: "/task/[id]", params: { id: r.taskId } });
    });
  }, [done]);
}

/** A button on the focus pill, done once HALO is open. Each checks the timer first: the pill may be a moment behind. */
function runLiveAct(a: LiveAct) {
  const s = usePlan.getState(), run = s.focusRun;
  if (!run) return;
  const st = runState(run, appNow());
  const onBreak = !st.finished && run.segs[st.seg].kind !== "focus";
  if (a === "pause" && !st.paused && !st.finished) s.pauseFocus();
  else if (a === "resume" && st.paused) s.pauseFocus();
  else if (a === "skip" && onBreak) s.skipFocus();
  else if (a === "more" && st.finished) s.extendFocus(5);
}

/** The focus pill (a Live Update on Android 16): there while you are away from HALO during focus, gone when you come back. */
function useFocusPill(done: boolean) {
  useEffect(() => {
    if (!done || !liveSupported) return;
    const act = () => { const a = takeLiveAct(); if (a) runLiveAct(a); };
    hideLive();
    act();
    onLiveAct(act);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") { hideLive(); act(); return; }
      if (state !== "background") return;
      const { focusRun: run, sessions, tasks, voice, prefs } = usePlan.getState();
      const ses = run && sessions.find((x) => x.id === run.sessionId);
      const t = ses && tasks.find((x) => x.id === ses.taskId);
      if (run && t) showLive(livePayload(run, t.title, voice, appNow(), Date.now(), prefs.character));
    });
    return () => { sub.remove(); onLiveAct(null); };
  }, [done]);
}

function Root() {
  const { c } = useTheme();
  const done = usePlan((s) => s.welcome === "done");
  useReminderTaps(done);
  useFocusPill(done);
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={!done}><Stack.Screen name="welcome" /></Stack.Protected>
        <Stack.Protected guard={done}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="task/[id]" />
        <Stack.Screen name="settings/[section]" />
        <Stack.Screen name="review" />
        <Stack.Screen name="history" />
        <Stack.Screen name="crash" />
        <Stack.Screen name="add" options={{ presentation: "formSheet", sheetAllowedDetents: [0.92], sheetCornerRadius: 28, sheetGrabberVisible: true }} />
        <Stack.Screen name="gemma" />
        <Stack.Screen name="design" />
        <Stack.Screen name="focus" options={{ presentation: "fullScreenModal", animation: "fade" }} />
        <Stack.Screen name="move/[id]" options={{ presentation: "formSheet", sheetAllowedDetents: [0.92], sheetCornerRadius: 28, sheetGrabberVisible: true }} />
        <Stack.Screen name="fit/[id]" options={{ presentation: "formSheet", sheetAllowedDetents: [0.92], sheetCornerRadius: 28, sheetGrabberVisible: true }} />
        <Stack.Screen name="fixed" options={{ presentation: "formSheet", sheetAllowedDetents: [0.92], sheetCornerRadius: 28, sheetGrabberVisible: true }} />
        <Stack.Screen name="checkin" options={{ presentation: "formSheet", sheetAllowedDetents: [0.92], sheetCornerRadius: 28, sheetGrabberVisible: true }} />
        <Stack.Screen name="demo" options={{ presentation: "formSheet", sheetAllowedDetents: [0.92], sheetCornerRadius: 28, sheetGrabberVisible: true }} />
        </Stack.Protected>
      </Stack>
      <HaloBubble />
    </>
  );
}

export default function RootLayout() {
  const [fonts] = useFonts({ PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  const data = usePlanLifecycle();
  const loaded = fonts && data.ready;
  useEffect(() => { if (loaded) SplashScreen.hideAsync(); }, [loaded]);
  if (!loaded) return null;
  if (data.failed) return <SafeAreaProvider><SystemError title={copy.errors.dbTitle} body={copy.errors.dbBody} action={copy.errors.tryAgain} onAction={data.retry} /></SafeAreaProvider>;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <Root />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
