/*
  Small vibrations and a few sounds. Vibration is React Native's own: expo-haptics plays at most 70 of 255 strength,
  which is barely felt on a phone in the hand. Sound needs expo-audio; a build without it (or the web) stays silent.
  Sounds are off until the user turns them on, and only mark real moments: never an ordinary tap.
*/
import { requireOptionalNativeModule } from "expo";
import { Platform, Vibration } from "react-native";
import type { AudioPlayer } from "expo-audio";

export type Feel = "light" | "tick" | "hour" | "listen" | "planned" | "done" | "taskDone" | "warn" | "removed";

let haptics = true, sounds = false;
export function setFeel(next: { haptics: boolean; sounds: boolean }): void { haptics = next.haptics; sounds = next.sounds; }

const onPhone = Platform.OS === "android";
const hasAudio = onPhone && !!requireOptionalNativeModule("ExpoAudio");

/** Milliseconds: one number is one buzz, a list is wait, buzz, pause, buzz… Longer feels stronger. */
export const EFFECT: Record<Feel, number | number[]> = {
  light: 18, tick: 12, hour: 24, listen: 45,
  planned: [0, 25, 70, 40], done: [0, 30, 70, 50], taskDone: [0, 30, 60, 30, 60, 80], warn: [0, 50, 90, 50], removed: 40,
};
/** The only moments with a sound. */
export const SOUND: Partial<Record<Feel, "done" | "taskDone">> = { done: "done", taskDone: "taskDone" };

const players: Partial<Record<"done" | "taskDone", AudioPlayer>> = {};
async function play(name: "done" | "taskDone"): Promise<void> {
  const audio = await import("expo-audio");
  // never pauses the user's music
  await audio.setAudioModeAsync({ interruptionMode: "mixWithOthers", playsInSilentMode: false });
  const p = (players[name] ??= audio.createAudioPlayer(name === "done" ? require("../../assets/sounds/done.wav") : require("../../assets/sounds/task-done.wav")));
  p.volume = 1;
  await p.seekTo(0);
  p.play();
}

let last = 0;
export function feel(kind: Feel): void {
  if (haptics && onPhone) {
    const now = Date.now();
    // a fast spin crosses many steps: at most ~20 ticks a second, or it becomes one long buzz
    if (kind !== "tick" || now - last > 50) {
      last = now;
      Vibration.vibrate(EFFECT[kind]);
    }
  }
  const s = SOUND[kind];
  if (sounds && hasAudio && s) play(s).catch(() => {});
}
