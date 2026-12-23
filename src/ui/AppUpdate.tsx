/*
  New versions of HALO's code arrive in the background (expo-updates checks when the app opens).
  Once one is downloaded, a bar above the tabs offers to restart into it, and the You page shows the
  version with a "Check" button. In the web preview and in development builds updates are off.
*/
import Constants from "expo-constants";
import { usePathname } from "expo-router";
import * as Updates from "expo-updates";
import { X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as copy from "../copy";
import { fmtDate } from "../engine/time";
import { useLaunching } from "../launch/stage";
import { usePlan } from "../state/store";
import { barHeight } from "./barSize";
import { mix } from "./color";
import { useTheme } from "./ThemeProvider";
import { TOUCH } from "./theme";

export type UpdateStatus = "off" | "idle" | "checking" | "downloading" | "ready" | "current" | "failed";

const HOUR = 3600_000;
/** updates reach only the installed app (not the web preview or a development build) */
const updatesOn = () => Updates.isEnabled && Platform.OS !== "web";
/** when the app last asked for a new version (the launch itself asks) */
let lastAsk = Date.now();

/** Ask for a new version and download it if there is one. Failures show through the hook's state. */
export async function checkNow() {
  if (!updatesOn()) return;
  lastAsk = Date.now();
  try {
    const r = await Updates.checkForUpdateAsync();
    if (r.isAvailable) await Updates.fetchUpdateAsync();
  } catch { /* the hook's checkError / downloadError say what went wrong */ }
}

export function restartNow() {
  Updates.reloadAsync().catch(() => { /* nothing to do: the next start uses the new version anyway */ });
}

/** The version, how the running code got here, and where an update stands. */
export function useAppUpdate() {
  const u = Updates.useUpdates();
  const version = Constants.expoConfig?.version ?? Updates.runtimeVersion ?? "";
  const run = u.currentlyRunning;
  const since = !updatesOn() || run.isEmbeddedLaunch || !run.createdAt ? copy.update.installed : copy.update.updated(fmtDate(run.createdAt.getTime()));
  let status: UpdateStatus = "idle";
  if (!updatesOn()) status = "off";
  else if (u.isUpdatePending) status = "ready";
  else if (u.isDownloading) status = "downloading";
  else if (u.isChecking) status = "checking";
  else if (u.checkError || u.downloadError) status = "failed";
  else if (u.lastCheckForUpdateTimeSinceRestart && !u.isUpdateAvailable) status = "current";
  return { version, since, status, readyId: u.downloadedUpdate?.updateId ?? "" };
}

const TABS = new Set(["/today", "/week", "/tasks", "/you"]);

/** "A new version of HALO is ready · Restart" above the tabs, until it is used or put off. */
export function UpdateBar() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const launching = useLaunching();
  const { status, readyId } = useAppUpdate();
  const haloSpeaks = usePlan((s) => !!s.halo && s.haloView === "shown");
  const [later, setLater] = useState("");

  // coming back to the app after a while also asks (the launch is the only automatic check)
  useEffect(() => {
    if (!updatesOn()) return;
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active" && Date.now() - lastAsk > 6 * HOUR) void checkNow();
    });
    return () => sub.remove();
  }, []);

  if (status !== "ready" || later === readyId || launching || haloSpeaks || !TABS.has(path)) return null;
  const fg = c.flat ? c.onPale : "#FFFFFF";
  const bg = c.flat ? c.pale : c.heroA;
  return (
    <View accessibilityLiveRegion="polite" style={[s.bar, { bottom: barHeight(insets.bottom) + 14, backgroundColor: bg }]}>
      <Text style={[s.txt, { color: fg }]}>{copy.update.ready}</Text>
      <Pressable accessibilityRole="button" onPress={restartNow} style={s.btn}>
        <Text style={[s.btnTxt, { color: c.flat ? c.paleAction : c.accentPale }]}>{copy.update.restart}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.update.later} onPress={() => setLater(readyId)} style={s.btn}>
        <X size={16} color={mix(fg, bg, 0.25)} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { position: "absolute", left: 12, right: 12, zIndex: 20, flexDirection: "row", alignItems: "center", minHeight: 52, paddingLeft: 16, paddingRight: 4, borderRadius: 14, elevation: 8 },
  txt: { flex: 1, paddingVertical: 8, fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_600SemiBold" },
  btn: { minWidth: TOUCH, minHeight: TOUCH, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" },
  btnTxt: { fontSize: 13.5, lineHeight: 19, fontFamily: "PlusJakartaSans_800ExtraBold" },
});
