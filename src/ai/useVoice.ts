import { useEffect, useRef, useState } from "react";
import { useSharedValue } from "react-native-reanimated";
import { micAllowed, pushLevel, startListening, type Listening, type VoiceProblem } from "./voice";

/**
 * How long a press lasts before `warm()` starts the recogniser. A quick tap (to type) is over by then and never
 * opens the microphone; a press that lasts is likely a hold, and the recogniser gets its head start.
 */
export const WARM_MS = 150;

/** The phone's own clock: waiting for words is never sped up by the demo tools. */
const realNow = () => Date.now();

/** One listening's state. `over` settles when it has ended and handed over its words. */
function idle() {
  let ended = () => {};
  const over = new Promise<void>((done) => { ended = done; });
  return { rec: null as Listening | null, text: "", done: null as null | ((t: string) => void), live: false, heard: false, stopping: false, quiet: false, over, ended };
}

/**
 * Listening as React state. `finish()` stops and resolves with the final words (or what was heard so far,
 * if the recogniser is slow to send them); `cancel()` throws the words away.
 * `starting` is true while the recogniser gets ready: it needs a moment after starting, and words said before it hears
 * are lost, so the screen says "Getting ready…" until then. (Also while a start waits for the last listening to finish.)
 * `warm()` starts it early, for a press that may become a hold: `WARM_MS` later, and only if the microphone is already
 * allowed (asking waits for a real hold). Its problems stay quiet until `start()` takes it over; one that failed starts again.
 * `drop()` is `cancel()` for a press: it throws away what this press started, but a listening that is already finishing
 * (released a moment ago, its last words still coming) is left to hand them to the `finish()` that asked for them.
 * `start({ waitMs, pauseMs })` is patient, for the widget's add sheet, where nobody holds a button: it listens through
 * pauses (continuous mode) and decides itself when the person is done: `pauseMs` after the last new words, or `waitMs`
 * if nothing is said at all. If the phone's recogniser stops early anyway, it is quietly started again.
 */
export function useVoice(onProblem: (p: VoiceProblem) => void) {
  const [listening, setListening] = useState(false);
  const [starting, setStarting] = useState(false);
  const [text, setText] = useState("");
  const r = useRef(idle());
  const early = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** bumped by finish, drop and cancel: a start still waiting for the last listening to end then stays put */
  const wanted = useRef(0);
  /** recent loudness for the wave, 0 to 1, newest last */
  const levels = useSharedValue<number[]>([]);
  const level = (v: number) => { levels.value = pushLevel(levels.value, v); };

  const settle = () => {
    r.current.live = false;
    setListening(false); setStarting(false);
    const d = r.current.done; r.current.done = null;
    d?.(r.current.text);
    r.current.ended();
  };

  const unwarm = () => { if (early.current) { clearTimeout(early.current); early.current = null; } };

  const begin = async (opts?: { waitMs?: number; pauseMs?: number; quiet?: boolean }) => {
    if (r.current.live) return;
    r.current = { ...idle(), live: true, quiet: !!opts?.quiet };
    levels.value = [];
    setText(""); setListening(true); setStarting(true);
    // where loudness is not reported (the browser), new words move the wave instead; a quiet beat keeps it scrolling
    const me = r.current;   // this listening only: a later one has its own timer
    const beat = setInterval(() => { if (!me.live) clearInterval(beat); else if (!me.heard) level(0); }, 90);
    const patient = !!opts?.waitMs;
    const until = realNow() + (opts?.waitMs ?? 0);
    // the person is done: nothing said within the wait, or a long enough pause after the last words
    let quiet: ReturnType<typeof setTimeout> | null = null;
    const doneSoon = (ms: number) => {
      if (quiet) clearTimeout(quiet);
      quiet = setTimeout(() => { if (me.live && me === r.current && !me.stopping) void finish(); }, ms);
    };
    if (patient) doneSoon(opts!.waitMs!);
    // nothing said yet, nobody stopped it, and still within the wait: listen again instead of giving up
    const again = () => patient && me.live && !me.stopping && realNow() < until && !me.text.trim();
    const end = () => { if (quiet) clearTimeout(quiet); if (me === r.current) settle(); };
    const listen = async (): Promise<void> => {
      const rec = await startListening({
        onReady: () => { if (me === r.current && me.live && !me.stopping) setStarting(false); },
        onText: (t) => {
          if (!me.heard && t !== me.text) { level(0.55); level(0.8); level(0.4); }
          if (patient && t.trim() && t !== me.text) doneSoon(opts?.pauseMs ?? 3500);
          me.text = t; setText(t);
        },
        onLevel: (v) => { me.heard = true; level(v); },
        // started again: deaf until it says it is ready again
        onEnd: () => { if (again()) { if (me === r.current) setStarting(true); void listen(); return; } end(); },
        onProblem: (p) => { if (p === "no-speech" && again()) return;   // its "end" follows and listens again
          if (!me.quiet) onProblem(p);
          end(); },
      }, { continuous: patient });
      if (!rec) { end(); return; }
      if (!me.live) { rec.abort(); return; }   // released before the microphone was ready
      me.rec = rec;
    };
    await listen();
  };

  const warm = () => {
    if (r.current.live || early.current || !micAllowed()) return;
    early.current = setTimeout(() => { early.current = null; void begin({ quiet: true }); }, WARM_MS);
  };

  const start = async (opts?: { waitMs?: number; pauseMs?: number }) => {
    unwarm();
    const ticket = ++wanted.current;
    const last = r.current;
    if (last.live && !last.stopping) { last.quiet = false; return; }   // started early by warm(): from now on it is for real
    if (last.live) {   // the last one is still sending its final words: it ends first
      setStarting(true);
      await last.over;
      if (ticket !== wanted.current) return;   // let go while waiting
    }
    await begin(opts);
  };

  const finish = () => new Promise<string>((resolve) => {
    unwarm();
    wanted.current++;
    if (!r.current.live) { resolve(r.current.text); return; }
    if (r.current.stopping) { setStarting(false); resolve(""); return; }   // still finishing for an earlier finish(): nothing new was heard
    r.current.done = resolve;
    r.current.stopping = true;
    setStarting(false);
    if (r.current.rec) r.current.rec.stop(); else settle();
    setTimeout(() => { if (r.current.done === resolve) settle(); }, 1500);
  });

  /** Throws a listening's words away. One that already ended is left alone: stopped again, the recogniser would send another "end". */
  const discard = (me: typeof r.current) => {
    me.stopping = true;
    me.text = "";
    if (me.live) { me.rec?.abort(); settle(); }
    setText("");
  };

  const drop = () => {
    unwarm();
    wanted.current++;
    const me = r.current;
    if (me.live && me.stopping) { setStarting(false); return; }   // finishing for an earlier finish(): its words are not this press's
    discard(me);
  };

  const cancel = () => {
    unwarm();
    wanted.current++;
    discard(r.current);
  };

  useEffect(() => () => {
    if (early.current) clearTimeout(early.current);
    if (r.current.live) r.current.rec?.abort();
  }, []);
  return { listening, starting, text, levels, warm, start, finish, drop, cancel };
}
