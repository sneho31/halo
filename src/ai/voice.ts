/*
  Speech to text with the phone's own recogniser (expo-speech-recognition). The words go into the same parser as typing.
  A build without the module, or a browser without speech recognition, gets "unavailable" and the user types instead.
*/
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type VoiceProblem = "denied" | "unavailable" | "no-speech" | "other";
export interface VoiceEvents {
  onText: (text: string, final: boolean) => void;
  onEnd: () => void;
  onProblem: (p: VoiceProblem) => void;
  /** how loud it is right now, 0 (silence) to 1; only phones report it */
  onLevel?: (level: number) => void;
}
export interface Listening { stop: () => void; abort: () => void }

export function voiceAvailable(): boolean {
  if (Platform.OS !== "web") return !!requireOptionalNativeModule("ExpoSpeechRecognition");
  const w = typeof window === "undefined" ? undefined : (window as unknown as Record<string, unknown>);
  return !!(w?.SpeechRecognition || w?.webkitSpeechRecognition);
}

/** What each recogniser error means for the user. "aborted" is the user cancelling: not a problem. */
export function problemOf(code: string): VoiceProblem | null {
  if (code === "aborted") return null;
  if (code === "not-allowed" || code === "service-not-allowed") return "denied";
  if (code === "no-speech" || code === "speech-timeout") return "no-speech";
  if (code === "language-not-supported" || code === "audio-capture") return "unavailable";
  return "other";
}

/** The recogniser's loudness (-2 to 10; below 0 is silence) as 0 to 1. */
export function loudness(v: number): number {
  return Math.max(0, Math.min(1, v / 8));
}

/** One more moment of loudness at the end of the recent history, which keeps its length. */
export function pushLevel(history: number[], level: number, keep = 40): number[] {
  const out = history.length >= keep ? history.slice(history.length - keep + 1) : history.slice();
  out.push(level);
  return out;
}

/** Spoken words as a sentence: trimmed, single spaces, first letter capital. */
export function tidy(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "";
}

/** Load the recogniser ahead of time, so the first hold starts listening at once instead of losing its first words. */
export function prepareVoice(): void {
  if (voiceAvailable()) import("expo-speech-recognition").catch(() => {});
}

export async function startListening(ev: VoiceEvents): Promise<Listening | null> {
  if (!voiceAvailable()) { ev.onProblem("unavailable"); return null; }
  const { ExpoSpeechRecognitionModule: M } = await import("expo-speech-recognition");
  const perm = await M.requestPermissionsAsync();
  if (!perm.granted) { ev.onProblem("denied"); return null; }
  const subs = [
    M.addListener("result", (e) => ev.onText(tidy(e.results[0]?.transcript ?? ""), e.isFinal)),
    M.addListener("error", (e) => { const p = problemOf(e.error); if (p) ev.onProblem(p); }),
    M.addListener("volumechange", (e) => ev.onLevel?.(loudness(e.value))),
    M.addListener("end", () => { subs.forEach((s) => s.remove()); ev.onEnd(); }),
  ];
  M.start({
    lang: "en-US", interimResults: true, continuous: false, maxAlternatives: 1,
    volumeChangeEventOptions: { enabled: true, intervalMillis: 70 },
    // a short pause is still part of the sentence ("Essay by Friday ... about three hours")
    androidIntentOptions: { EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1800, EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1500 },
  });
  return { stop: () => M.stop(), abort: () => M.abort() };
}
