/* Focus rounds (Pomodoro-style). Breaks sit inside the planned session, so the calendar stays true.
   Defaults follow the classic 25/5 rhythm with a longer break every 4 rounds; users can change or switch them off.
   Evidence: fixed breaks gave less fatigue and better concentration than self-chosen breaks (Biwer et al., 2023). */

export interface FocusCfg {
  breaks: boolean;
  focusMin: number;
  breakMin: number;
  longEvery: number;
  longMin: number;
}

export const DEFAULT_FOCUS: FocusCfg = { breaks: true, focusMin: 25, breakMin: 5, longEvery: 4, longMin: 15 };

export type SegKind = "focus" | "break" | "long";
export interface Seg { kind: SegKind; min: number }

export function rounds(sessionMin: number, cfg: FocusCfg): Seg[] {
  if (!cfg.breaks || sessionMin <= cfg.focusMin + 5) return [{ kind: "focus", min: sessionMin }];
  const out: Seg[] = [];
  let left = sessionMin;
  let n = 0;
  while (left > 0) {
    const f = Math.min(cfg.focusMin, left);
    out.push({ kind: "focus", min: f });
    left -= f;
    n++;
    if (left <= 0) break;
    const long = cfg.longEvery > 0 && n % cfg.longEvery === 0;
    const b = Math.min(long ? cfg.longMin : cfg.breakMin, left);
    if (left - b < 10) { out[out.length - 1].min += left; left = 0; break; } // too little left for another round
    out.push({ kind: long ? "long" : "break", min: b });
    left -= b;
  }
  return out;
}

export const focusMinutes = (segs: Seg[]) => segs.filter((s) => s.kind === "focus").reduce((a, s) => a + s.min, 0);
export const roundCount = (segs: Seg[]) => segs.filter((s) => s.kind === "focus").length;

export function rhythmText(segs: Seg[], cfg: FocusCfg): string {
  const n = roundCount(segs);
  if (n === 1) return `1 round · ${segs[0].min} min of focus`;
  return `${n} rounds · ${cfg.focusMin} min focus · ${cfg.breakMin} min breaks`;
}

export function clock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}
