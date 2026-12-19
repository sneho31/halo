import { useEffect, useRef, useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import { pushLevel, startListening, type Listening, type VoiceProblem } from "./voice";

/**
 * Listening as React state. `finish()` stops and resolves with the final words (or what was heard so far,
 * if the recogniser is slow to send them); `cancel()` throws the words away.
 */
export function useVoice(onProblem: (p: VoiceProblem) => void) {
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const r = useRef({ rec: null as Listening | null, text: "", done: null as null | ((t: string) => void), live: false, heard: false });
  /** recent loudness for the wave, 0 to 1, newest last */
  const levels = useSharedValue<number[]>([]);
  const level = (v: number) => { levels.value = pushLevel(levels.value, v); };

  const settle = () => {
    r.current.live = false;
    setListening(false);
    const d = r.current.done; r.current.done = null;
    d?.(r.current.text);
  };

  const start = async () => {
    if (r.current.live) return;
    r.current = { rec: null, text: "", done: null, live: true, heard: false };
    levels.value = [];
    setText(""); setListening(true);
    // where loudness is not reported (the browser), new words move the wave instead; a quiet beat keeps it scrolling
    const me = r.current;   // this listening only: a later one has its own timer
    const beat = setInterval(() => { if (!me.live) clearInterval(beat); else if (!me.heard) level(0); }, 90);
    const rec = await startListening({
      onText: (t) => { if (!r.current.heard && t !== r.current.text) { level(0.55); level(0.8); level(0.4); } r.current.text = t; setText(t); },
      onLevel: (v) => { r.current.heard = true; level(v); },
      onEnd: settle,
      onProblem: (p) => { onProblem(p); settle(); },
    });
    if (!rec) { settle(); return; }
    if (!r.current.live) { rec.abort(); return; }   // released before the microphone was ready
    r.current.rec = rec;
  };

  const finish = () => new Promise<string>((resolve) => {
    if (!r.current.live) { resolve(r.current.text); return; }
    r.current.done = resolve;
    r.current.rec ? r.current.rec.stop() : settle();
    setTimeout(() => { if (r.current.done === resolve) settle(); }, 1500);
  });

  const cancel = () => {
    r.current.text = "";
    r.current.rec?.abort();
    settle();
    setText("");
  };

  useEffect(() => () => { r.current.rec?.abort(); }, []);
  return { listening, text, levels, start, finish, cancel };
}
