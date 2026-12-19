/*
  Small vibrations and a few sounds. Vibration is React Native's own: expo-haptics plays at most 70 of 255 strength,
  which is barely felt on a phone in the hand. Sound needs expo-audio; a build without it (or the web) stays silent.
  Sounds are off until the user turns them on, and only mark real moments: something done, or the time dial turning.
  On Android they stay quiet while the phone is on silent or vibrate (expo-audio, playsInSilentMode false).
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

type Sound = "done" | "taskDone" | "tick" | "hour";
/** The only moments with a sound. */
export const SOUND: Partial<Record<Feel, Sound>> = { done: "done", taskDone: "taskDone", tick: "tick", hour: "hour" };
const FILE: Record<Sound, number> = {
  done: require("../../assets/sounds/done.wav"),
  taskDone: require("../../assets/sounds/task-done.wav"),
  tick: require("../../assets/sounds/tick.wav"),
  hour: require("../../assets/sounds/tick-hour.wav"),
};
const VOLUME: Record<Sound, number> = { done: 1, taskDone: 1, tick: 0.55, hour: 0.7 };
/** Ticks can come faster than one finishes, so each has a few players taking turns. */
const POOL: Record<Sound, number> = { done: 1, taskDone: 1, tick: 4, hour: 2 };

const players: Partial<Record<Sound, AudioPlayer[]>> = {};
const turn: Partial<Record<Sound, number>> = {};
let modeSet = false;
async function play(name: Sound): Promise<void> {
  const audio = await import("expo-audio");
  if (!modeSet) {
    // never pauses the user's music, and quiet when the phone is
    await audio.setAudioModeAsync({ interruptionMode: "mixWithOthers", playsInSilentMode: false });
    modeSet = true;
  }
  const list = (players[name] ??= Array.from({ length: POOL[name] }, () => audio.createAudioPlayer(FILE[name])));
  const p = list[(turn[name] = ((turn[name] ?? -1) + 1) % list.length)];
  p.volume = VOLUME[name];
  await p.seekTo(0);
  p.play();
}

// a sound that can't play is never an error the user sees; in development it is reported
const warn = (e: unknown) => { if (__DEV__) console.warn("HALO sound did not play", e); };

/** Play the chime once, so turning Sounds on shows what it will sound like. */
export function previewSound(): void {
  if (hasAudio) play("done").catch(warn);
}

let lastBuzz = 0, lastTick = 0;
export function feel(kind: Feel): void {
  const now = Date.now();
  const tick = kind === "tick";
  if (haptics && onPhone && (!tick || now - lastBuzz > 50)) {
    // a fast spin crosses many steps: at most ~20 a second, or it becomes one long buzz
    lastBuzz = now;
    Vibration.vibrate(EFFECT[kind]);
  }
  const s = SOUND[kind];
  if (sounds && hasAudio && s && (!tick || now - lastTick > 45)) {
    lastTick = tick ? now : lastTick;
    play(s).catch(warn);
  }
}
