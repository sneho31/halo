import * as copy from "../../copy";
import { dayList } from "../../engine/dayClash";
import { fmtClock, fmtDur, fromTo, isClock12, WD } from "../../engine/time";
import { span, type DialNote } from "./geometry";

/* The words in and under the dial: a block's time, what a drag ran into, and short day lists like "Tu Th". */

const SHORT = WD.map((d) => d.slice(0, 2));
export const days = (ds: number[]) => dayList(ds, SHORT);
export const shortDay = (d: number) => SHORT[d];
const ending = (e: number) => (e === 1440 && !isClock12() ? "24:00" : fmtClock(e % 1440));
/** "8:00 – 9:30" (24:00 for a time that ends at midnight) */
export const clockSpan = (s: number, e: number) => fromTo(fmtClock(s), ending(e));
/** The middle of the dial for one block. On a 12-hour clock its end and its length are too wide for one line. */
export const middle = (top: string, s: number, e: number) => ({ top, big: fmtClock(s), sub: `to ${ending(e)}${isClock12() ? "\n" : " · "}${fmtDur(span(s, e))}` });

/** `held`: a finger is still on it, so it can go on past what is in the way. */
export function noteText(n: DialNote, held = true): string {
  switch (n.kind) {
    case "stop": return copy.you.stopAt(fmtClock(n.at % 1440), n.hit.title, days(n.hit.days));
    case "jump": return copy.you.jumpPast(n.hit.title, days(n.hit.days), fmtClock(n.at % 1440)) + (held ? ` ${copy.you.keepDragging}` : "");
    case "fill": return copy.you.fills(fmtDur(n.len), fmtDur(n.full));
    case "none": return copy.you.noRoom;
  }
}
