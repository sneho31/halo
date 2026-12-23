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
  /** The recogniser hears from now on. It needs a moment to get there after it starts (the phone opens the
   microphone and its speech service), and words said before this are lost: say "Listening…" only from here. */
  onReady?: () => void;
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

/** The words so far plus a new piece of speech; the piece's capital is dropped mid-sentence. */
export function joinSpeech(said: string, piece: string): string {
  if (!piece) return said;
  if (!said) return piece;
  return `${said} ${piece[0].toLowerCase()}${piece.slice(1)}`;
}

type Recogniser = (typeof import("expo-speech-recognition"))["ExpoSpeechRecognitionModule"];
let loaded: Recogniser | null | undefined;
/** The microphone is known to be allowed (checked without asking), so a start needs no question first. */
let micOk = false;
/** The last listening's "end". A new listening waits for it: heard by the new one, it would end that one at once. */
let lastEnd: Promise<void> = Promise.resolve();

/** The recogniser, loaded on first use like the app's other optional phone modules; null where it can't load. */
function recogniser(): Recogniser | null {
  if (loaded !== undefined) return loaded;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when used, and only where the module exists
  try { loaded = (require("expo-speech-recognition") as typeof import("expo-speech-recognition")).ExpoSpeechRecognitionModule; } catch { loaded = null; }
  return loaded;
}

/** Load the recogniser and check the microphone ahead of time, without asking, so a hold can start listening at once. */
export function prepareVoice(): void {
  if (!voiceAvailable() || Platform.OS === "web") return;   // a browser asks for the microphone itself, when listening starts
  recogniser()?.getPermissionsAsync().then((p) => { micOk = p.granted; }).catch(() => {});
}

/** Listening can start with no question to the user: the recogniser is loaded and the microphone already allowed. */
export function micAllowed(): boolean {
  return micOk && !!loaded;
}

/** Waits for the last listening to end, or `ms` at most: an "end" that never comes must not block the next one. */
function afterLast(ms: number): Promise<void> {
  return new Promise((done) => {
    const t = setTimeout(done, ms);
    void lastEnd.then(() => { clearTimeout(t); done(); });
  });
}

/**
  `continuous`: keep listening through pauses until stopped (Android 13+). The recogniser then sends the speech in
  pieces; they are joined here, so `onText` always gets everything said so far.
*/
export async function startListening(ev: VoiceEvents, opts: { continuous?: boolean } = {}): Promise<Listening | null> {
  const M = voiceAvailable() ? recogniser() : null;
  if (!M) { ev.onProblem("unavailable"); return null; }
  // asking takes a trip to the phone and back before the recogniser can start, so ask only when it isn't known
  // to be allowed; the recogniser checks again itself and reports "not-allowed" if it was taken away since
  if (!micOk) {
    const perm = await M.requestPermissionsAsync();
    if (!perm.granted) { ev.onProblem("denied"); return null; }
    micOk = true;
  }
  await afterLast(400);
  let ended = () => {};
  lastEnd = new Promise((done) => { ended = done; });
  let said = "";   // the pieces already finished, in continuous mode
  const subs = [
    M.addListener("start", () => ev.onReady?.()),
    M.addListener("result", (e) => {
      const t = tidy(e.results[0]?.transcript ?? "");
      if (!opts.continuous) { ev.onText(t, e.isFinal); return; }
      const all = joinSpeech(said, t);
      if (e.isFinal) said = all;
      ev.onText(all, e.isFinal);
    }),
    M.addListener("error", (e) => {
      const p = problemOf(e.error);
      if (p === "denied") micOk = false;   // taken away in the phone's settings: ask again next time
      if (p) ev.onProblem(p);
    }),
    M.addListener("volumechange", (e) => ev.onLevel?.(loudness(e.value))),
    M.addListener("end", () => { subs.forEach((s) => s.remove()); ended(); ev.onEnd(); }),
  ];
  M.start({
    lang: "en-US", interimResults: true, continuous: !!opts.continuous, maxAlternatives: 1,
    volumeChangeEventOptions: { enabled: true, intervalMillis: 70 },
    // a short pause is still part of the sentence ("Essay by Friday ... about three hours")
    androidIntentOptions: { EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1800, EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1500 },
  });
  return { stop: () => M.stop(), abort: () => M.abort() };
}
