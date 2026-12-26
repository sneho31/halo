/* HALO scheduling engine.
   Deterministic: the same inputs give the same plan. AI never places sessions; only this file does.
   Rules follow docs/HALO Scheduling Rules.md in simplified form:
   estimate correction, 15-min slots, sleep and fixed times blocked, free-time reserve,
   daily limit, front-tilted spread, buffer before the deadline, peak-focus preference,
   breaks between sessions, 60-min freeze window, pins, minimal-change repair, a reason for every session. */

import type { Commitment, FitOption, Move, PlanInput, PlanResult, Profile, Session, Task, TaskType } from "./types";
import {
  MIN, MONTHS, WD_LONG, addDays, atMinutes, ceilTo, dayKey, dayOf, daysBetween, floor15, fmtDur, fmtTime, partOfDay, round15, startOfDay, weekday,
} from "./time";

export const FREEZE_MIN = 60;
export const BREAK_MIN = 15;
const MAX_TRIES = 16;        // making room: sessions it may try to move, so a phone never freezes on a huge plan
export const MIN_SESSION = 15;   // the smallest slot on the 15-min grid
const MAX_PER_DAY = 4;   // at most this many sessions of one task in one day

/** Session length by task type, min / default / max in minutes, after research on attention. */
export const SESSION_LEN: Record<TaskType, { min: number; def: number; max: number }> = {
  focus: { min: 25, def: 50, max: 90 },
  learning: { min: 20, def: 40, max: 60 },
  routine: { min: 10, def: 25, max: 60 },
};
const ceil15 = (m: number) => Math.ceil(m / 15) * 15;
/** Shortest session HALO will plan for this type, on the 15-min grid: no fragments. */
export const minLen = (type: TaskType) => Math.max(15, ceil15(SESSION_LEN[type].min));

/** How many sessions a task can be split into so every session stays inside its type's range. */
export function sessionRange(type: TaskType, effortMin: number): { lo: number; hi: number; auto: number } {
  const L = SESSION_LEN[type];
  const lo = Math.max(1, Math.ceil(effortMin / L.max));
  let hi = Math.max(lo, Math.floor(effortMin / minLen(type)));
  if (effortMin <= 120) hi = Math.min(hi, Math.max(lo, 2));   // C6: tasks of 2 h or less get at most 2 sessions
  const auto = Math.min(hi, Math.max(lo, Math.round(effortMin / L.def)));
  return { lo, hi, auto };
}

type Interval = [number, number];
export interface Block { start: number; end: number; title: string; kind: "work" | "commitment"; id?: string; /** the calendar event it comes from */ cal?: string; allDay?: boolean }

let seq = 0;
const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;
const overlap = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
export const isActive = (s: Session) => s.state === "planned" || s.state === "started";
const lenMin = (s: { start: number; end: number }) => (s.end - s.start) / MIN;

/** Estimate correction for optimism: ×1.1 small, ×1.3 medium, ×1.5 large (learned values are used as given). */
export function corrected(t: Task): number {
  if (t.margin != null) return Math.max(15, ceil15(t.estimate + t.margin));   // the user chose how much margin to keep
  if (t.effortSource === "learned") return Math.max(15, round15(t.estimate));
  const f = t.factor || (t.estimate <= 60 ? 1.1 : t.estimate <= 240 ? 1.3 : 1.5);   // the factor is learned from this user's own timed tasks
  // on the grid, but never less than was asked for (20 min get 30, not 15), unless this user turned out to be quicker
  return Math.max(15, round15(t.estimate * f), f < 1 ? 0 : ceil15(t.estimate));
}

/** The user's own hours, on the 15-minute grid: the least a task needs, with no margin at all. */
export const ownTime = (t: Task) => Math.min(corrected(t), Math.max(15, ceil15(t.estimate)));

/** The margins to choose from, in minutes: none, a third, two thirds, HALO's usual one, and the one already chosen. Empty when there is nothing to trim. */
export function marginSteps(t: Task): number[] {
  const { margin, ...usual } = t;
  const own = ownTime(usual), full = corrected(usual);
  if (full <= own) return [];
  const steps = [0, 1 / 3, 2 / 3, 1].map((k) => round15(own + (full - own) * k)).map((total) => (total <= own ? 0 : total - t.estimate));
  return [...new Set(margin != null ? [...steps, margin] : steps)].sort((a, b) => a - b);
}

/**
 * Minutes of the user's own hours that have no place yet. The margin doesn't count: it gives way when time is short,
 * so a task is "At risk" only when this is above 0.
 */
export function ownShort(t: Task, sessions: Session[]): number {
  const planned = sessions.filter((s) => s.taskId === t.id && isActive(s)).reduce((a, s) => a + lenMin(s), 0);
  const have = t.doneMin + planned, short = ownTime(t) - have;
  if (have > 0 && t.estimate - have < 15) return 0;   // a few minutes missing (20 min planned as 15) are not a risk
  return short >= 15 ? short : 0;
}

/** Every session except the ones of this task that may be planned again: pinned, started and very near ones stay. */
export const splitAgain = (sessions: Session[], taskId: string, now: number) =>
  sessions.filter((s) => s.taskId !== taskId || s.state !== "planned" || s.pinned || s.start < now + FREEZE_MIN * MIN);

export const WAKE_BUFFER_MIN = 60;   // first hour after waking is never planned
export const COMMUTE_MIN = 30;       // time kept free after work

/** The blocks that start on this calendar day. One that runs past midnight ends on the next (its end is over 1440). */
export function blocksOn(dayMs: number, p: Profile, commitments: Commitment[]): Block[] {
  const wd = weekday(dayMs);
  const out: Block[] = [];
  if (p.workDays.includes(wd) && p.workEnd > p.workStart) out.push({ start: atMinutes(dayMs, p.workStart), end: atMinutes(dayMs, p.workEnd), title: "Work", kind: "work" });
  for (const c of commitments) {
    const on = c.date ? c.date === dayKey(dayMs) : c.days.includes(wd);
    if (on) out.push({ start: atMinutes(dayMs, c.start), end: atMinutes(dayMs, c.end), title: c.title, kind: "commitment", id: c.id, ...(c.cal ? { cal: c.cal } : {}), ...(c.allDay ? { allDay: true } : {}) });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The usual bedtime in minutes from the waking day's 0:00 (past midnight = over 1440). */
const bedOf = (p: Profile) => (p.sleep <= p.wake ? 1440 + p.sleep : Math.min(p.sleep, 1440));
/** Latest a late night can run: 4:00 the next morning. */
export const LATE_MAX = 1440 + 4 * 60;
/** How far past the usual bedtime a late night runs on this waking day (0 = a normal night). */
export function lateBy(dayMs: number, p: Profile): number {
  return p.late && p.late.day === dayKey(dayMs) ? Math.max(0, p.late.until - bedOf(p)) : 0;
}

export function awakeOf(dayMs: number, p: Profile): Interval {
  const sleep = bedOf(p) + lateBy(dayMs, p);   // past midnight: up to bedtime
  // after a late night the day starts later by as much, so the night's sleep stays as long as usual
  const start = p.wake + WAKE_BUFFER_MIN + lateBy(addDays(dayMs, -1), p);
  // someone who wakes just before midnight has no plannable time that day: an empty window, never a backwards one
  return [atMinutes(dayMs, Math.min(start, sleep)), atMinutes(dayMs, sleep)];
}

/** Every block a waking day can meet: its own, the next calendar day's when it runs past midnight, and what still runs from the day before. */
function blocksNear(day: number, p: Profile, commitments: Commitment[]): Block[] {
  const over = p.workEnd > 1440 || commitments.some((c) => c.end > 1440), late = p.sleep <= p.wake || lateBy(day, p) > 0;
  return [...(over ? blocksOn(addDays(day, -1), p, commitments) : []), ...blocksOn(day, p, commitments), ...(late ? blocksOn(addDays(day, 1), p, commitments) : [])];
}

/**
 * The fixed blocks of one waking day, from bedtime to bedtime: a 0:30 block belongs to the evening before it. One from
 * the day before that still runs after waking up (a night shift) is there too. A whole day off is on its own date.
 */
export function blocksOfDay(day: number, p: Profile, commitments: Commitment[]): Block[] {
  const wake = atMinutes(day, p.wake);
  return blocksNear(day, p, commitments).filter((b) => { const own = b.end - b.start >= 1440 * MIN ? startOfDay(b.start) : dayOf(b.start, p); return own === day || (own < day && b.start < day && b.end > wake); });
}

/** Blocked time used for planning: fixed blocks, with the commute after work added. */
const cutsOn = (day: number, p: Profile, commitments: Commitment[]): Interval[] =>
  blocksNear(day, p, commitments).map((b) => [b.start, b.end + (b.kind === "work" ? COMMUTE_MIN * MIN : 0)] as Interval);

function subtract(base: Interval[], cut: Interval[]): Interval[] {
  let out = base;
  for (const [cs, ce] of cut) {
    const next: Interval[] = [];
    for (const [s, e] of out) {
      if (ce <= s || cs >= e) next.push([s, e]);
      else { if (cs > s) next.push([s, cs]); if (ce < e) next.push([ce, e]); }
    }
    out = next;
  }
  return out;
}

export function dayCapacity(dayMs: number, inp: Pick<PlanInput, "profile" | "commitments" | "overrides">) {
  const p = inp.profile;
  const free = subtract([awakeOf(dayMs, p)], cutsOn(dayMs, p, inp.commitments));
  const freeMin = free.reduce((a, [s, e]) => a + (e - s) / MIN, 0);
  const rest = p.restDays.includes(weekday(dayMs));
  // the day after a late night is planned lighter: at most two thirds of the usual limit
  const limit = lateBy(addDays(dayMs, -1), p) ? floor15((p.dailyLimit * 2) / 3) : p.dailyLimit;
  // a late night is the user's own call: that day, the time they are awake is the only limit (no daily limit, no
  // free time kept for surprises), so a day that is already full still gets its extra hours
  const base = rest ? 0 : lateBy(dayMs, p) ? floor15(freeMin) : Math.min(limit, floor15(freeMin * (1 - p.reservePct)));
  const ov = inp.overrides[dayKey(dayMs)];
  return { capacity: ov != null ? Math.max(base, ov) : base, freeMin, rest };
}

function preferredWindow(dayMs: number, t: Task, p: Profile): Interval | null {
  if (t.type === "routine" || !p.chronotype || p.chronotype === "intermediate") return null;
  const [a0, a1] = awakeOf(dayMs, p);
  return p.chronotype === "evening" ? [Math.max(a0, atMinutes(dayMs, 17 * 60)), a1] : [a0, Math.min(a1, atMinutes(dayMs, 12 * 60))];
}

interface Ctx { preferred: boolean; fullBefore?: number }

/**
 * Split `total` minutes over days by weight, in whole 15-min units (largest remainder),
 * so the shares add up to exactly `total`: no minutes are lost to rounding.
 */
export function splitUnits(total: number, weights: number[]): number[] {
  const units = Math.round(total / 15);
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  const exact = weights.map((w) => (units * w) / wsum);
  const out = exact.map(Math.floor);
  let left = units - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]]++;
  return out.map((u) => u * 15);
}

export function planAll(inp: PlanInput, opts: { keepExisting: boolean; /** this task is planned before the others */ first?: string }): PlanResult {
  const { now, profile: p } = inp;
  const earliest = ceilTo(now + 15 * MIN, 15);
  const freezeEnd = now + FREEZE_MIN * MIN;
  const taskMap = new Map(inp.tasks.map((t) => [t.id, t]));
  const capCache = new Map<string, number>();
  const cap = (day: number) => {
    const k = dayKey(day);
    if (!capCache.has(k)) capCache.set(k, dayCapacity(day, inp).capacity);
    return capCache.get(k)!;
  };
  const load = new Map<string, number>();
  const keyOf = (s: Session) => dayKey(dayOf(s.start, p));
  const addLoad = (s: Session) => { const k = keyOf(s); load.set(k, (load.get(k) ?? 0) + lenMin(s)); };
  const kept: Session[] = [];
  const candidates: Session[] = [];

  for (const s of [...inp.sessions].sort((a, b) => a.start - b.start)) {
    const t = taskMap.get(s.taskId);
    if (!t) continue;
    if (!isActive(s)) { kept.push(s); if (s.state !== "moved") addLoad(s); continue; }
    if (t.done && s.state === "planned" && s.start >= now) continue;
    if (s.state === "started" || s.pinned || s.start < freezeEnd) { kept.push(s); addLoad(s); continue; }
    candidates.push(s);
  }

  const activeOn = (day: number) => kept.filter((s) => isActive(s) && keyOf(s) === dayKey(day));

  if (opts.keepExisting) {
    for (const s of candidates) {
      const t = taskMap.get(s.taskId)!;
      const day = dayOf(s.start, p);
      const [a0, a1] = awakeOf(day, p);
      const ok = s.start >= earliest && s.end <= t.deadline && s.start >= a0 && s.end <= a1
        && !cutsOn(day, p, inp.commitments).some(([b0, b1]) => overlap(s.start, s.end, b0, b1))
        && !kept.some((o) => isActive(o) && overlap(s.start, s.end, o.start, o.end))
        && (load.get(dayKey(day)) ?? 0) + lenMin(s) <= cap(day);
      if (ok) { kept.push(s); addLoad(s); }
    }
  }

  const findSlot = (day: number, len: number, t: Task, exact = false): { start: number; end: number; preferred: boolean } | null => {
    const [a0, a1] = awakeOf(day, p);
    const lo = Math.max(a0, dayOf(earliest, p) === day ? earliest : a0);
    // a late night's extra hours are for work that can't wait: tasks due by the end of the next day
    const cutoff = lateBy(day, p) && t.deadline > atMinutes(addDays(day, 2), 0) ? a1 - lateBy(day, p) * MIN : a1;
    const hi = Math.min(cutoff, t.deadline);
    const mn = minLen(t.type);
    if (hi - lo < mn * MIN) return null;
    const cuts: Interval[] = [
      ...cutsOn(day, p, inp.commitments),
      ...activeOn(day).map((s) => [s.start - BREAK_MIN * MIN, s.end + BREAK_MIN * MIN] as Interval),
    ];
    const free = subtract([[lo, hi]], cuts)
      .map(([s, e]) => [ceilTo(s, 15), e] as Interval)
      .filter(([s, e]) => e - s >= mn * MIN);
    if (!free.length) return null;
    const pref = preferredWindow(day, t, p);
    const clipped = pref ? free.map(([s, e]) => [Math.max(s, pref[0]), Math.min(e, pref[1])] as Interval).filter(([s, e]) => e - s >= mn * MIN) : [];
    const want = len * MIN;
    const pick = (list: Interval[], fullOnly: boolean) => {
      for (const [s, e] of list) {
        if (e - s >= want) return { start: s, end: s + want };
        if (!fullOnly) return { start: s, end: s + floor15((e - s) / MIN) * MIN };
      }
      return null;
    };
    const a = pick(clipped, true); if (a) return { ...a, preferred: true };
    const b = pick(free, true); if (b) return { ...b, preferred: false };
    if (exact) return null;
    const c = pick(clipped, false); if (c) return { ...c, preferred: true };
    const d = pick(free, false); if (d) return { ...d, preferred: false };
    return null;
  };

  const unplaced: Record<string, number> = {};
  const created: { s: Session; ctx: Ctx; t: Task; idx?: number; of?: number }[] = [];
  const order = inp.tasks.filter((t) => !t.done)
    .sort((a, b) => Number(b.id === opts.first) - Number(a.id === opts.first) || Number(!!b.urgent) - Number(!!a.urgent) || a.deadline - b.deadline);

  for (const t of order) {
    const plannedMin = kept.filter((s) => s.taskId === t.id && isActive(s)).reduce((a, s) => a + lenMin(s), 0);
    const need = round15(corrected(t) - t.doneMin - plannedMin);
    if (need < 15) continue;
    const firstDay = dayOf(earliest, p);
    const lastDay = dayOf(t.deadline - 1, p);
    const n = daysBetween(firstDay, lastDay) + 1;
    if (n <= 0) { unplaced[t.id] = need; continue; }
    const days = Array.from({ length: n }, (_, i) => addDays(firstDay, i));
    const buffer = n >= 3 ? Math.max(1, Math.round(0.15 * n)) : 0;
    const main = days.slice(0, n - buffer);

    const lens = SESSION_LEN[t.type];
    const mn = minLen(t.type);
    // a fixed number of equal sessions, spread across the window, one per day where possible:
    // chosen by the user, or 2 for a task of 2 h or less that is too long for one session
    // a user-chosen count is capped at what the task can hold, so no session is shorter than its type allows
    const chosen = t.sessions && t.sessions > 0 ? Math.min(t.sessions, sessionRange(t.type, need).hi) : 0;
    const fixed = chosen || (need > lens.max && need <= 120 ? 2 : 0);
    if (fixed) {
      const doneCount = inp.sessions.filter((x) => x.taskId === t.id && (x.state === "done" || x.state === "part")).length;
      const keptCount = kept.filter((x) => x.taskId === t.id && isActive(x)).length;
      const r = Math.max(1, fixed - doneCount - keptCount, Math.ceil(need / lens.max));   // never longer than the type maximum
      const of = doneCount + keptCount + r;
      const L = Math.max(15, round15(need / r));
      const pool = [...main, ...days.slice(n - buffer)];
      const targets = Array.from({ length: r }, (_, j) => Math.min(main.length - 1, Math.floor((j * main.length) / r)));
      let leftNeed = need;
      let cursor = 0;
      for (let j = 0; j < r; j++) {
        const len = j === r - 1 ? Math.max(15, round15(leftNeed)) : L;
        const tryDay = (i: number): boolean => {
          const day = pool[i];
          if (cap(day) - (load.get(dayKey(day)) ?? 0) < len) return false;
          const slot = findSlot(day, len, t, true);
          if (!slot) return false;
          const s: Session = { id: newId(), taskId: t.id, start: slot.start, end: slot.end, state: "planned", reason: "", more: [] };
          kept.push(s); addLoad(s);
          created.push({ s, t, ctx: { preferred: slot.preferred }, idx: keptCount + doneCount + j + 1, of });
          return true;
        };
        // first choice: the session's own day or later, one session per day
        let di = Math.max(targets[j], cursor);
        let ok = false;
        for (; di < pool.length; di++) if (tryDay(di)) { ok = true; break; }
        // otherwise any day before the deadline with room, even one that already has a session of this task
        if (!ok) for (di = 0; di < pool.length; di++) if (tryDay(di)) { ok = true; break; }
        if (!ok) { unplaced[t.id] = Math.max(0, round15(leftNeed)); break; }
        leftNeed -= len;
        if (leftNeed <= 0) break;
        cursor = di + (r <= pool.length ? 1 : 0);
      }
      continue;
    }
    const weights = main.map((_, i) => (main.length === 1 ? 1 : 1.2 - (0.4 * i) / (main.length - 1)));
    const shares = splitUnits(need, weights);   // whole 15-min units, summing exactly to `need`
    let carry = 0;
    let lastFull: number | undefined;

    const placeDay = (day: number, want: number): number => {
      const capLeft = cap(day) - (load.get(dayKey(day)) ?? 0);
      let amount = floor15(Math.min(want, capLeft));
      if (amount < mn) {
        if (want >= mn && cap(day) > 0 && capLeft < mn) lastFull = day;
        return 0;
      }
      let count = Math.max(1, Math.round(amount / lens.def));
      count = Math.min(count, MAX_PER_DAY);                     // C6: no more than 4 sessions of one task in a day…
      count = Math.max(count, Math.ceil(amount / lens.max));    // …unless the type's maximum length forces more
      count = Math.max(1, Math.min(count, Math.floor(amount / mn)));
      // equal-ish lengths in whole 15-min units that add up to `amount` exactly; each is ≥ mn because count ≤ amount / mn
      const lengths = splitUnits(amount, Array.from({ length: count }, () => 1));
      let placed = 0;
      for (let i = 0; i < count && amount - placed >= mn; i++) {
        const len = Math.min(amount - placed, lengths[i]);   // never past the day's budget
        const slot = findSlot(day, len, t);
        if (!slot) break;
        const s: Session = { id: newId(), taskId: t.id, start: slot.start, end: slot.end, state: "planned", reason: "", more: [] };
        kept.push(s); addLoad(s);
        created.push({ s, t, ctx: { preferred: slot.preferred, fullBefore: lastFull } });
        lastFull = undefined;
        placed += lenMin(s);
      }
      return placed;
    };

    // a task that fits one session of its type is never split: one session on the earliest day with room
    if (need <= lens.max) {
      // a small remainder of a task that is already partly planned or done is rounded up to the type's
      // shortest useful session, never planned as a fragment. A new short task keeps the user's length.
      const one = plannedMin > 0 || t.doneMin > 0 ? Math.max(need, mn) : need;
      let placedOne = false;
      for (const day of days) {
        if (cap(day) - (load.get(dayKey(day)) ?? 0) < one) continue;
        const slot = findSlot(day, one, t, true);
        if (!slot) continue;
        const s: Session = { id: newId(), taskId: t.id, start: slot.start, end: slot.end, state: "planned", reason: "", more: [] };
        kept.push(s); addLoad(s);
        created.push({ s, t, ctx: { preferred: slot.preferred, fullBefore: lastFull } });
        placedOne = true;
        break;
      }
      if (!placedOne) unplaced[t.id] = need;
      continue;
    }

    main.forEach((day, i) => {
      const want = shares[i] + carry;
      carry = want - placeDay(day, want);
    });
    // a leftover shorter than the type's shortest session is rounded up to one short session: no fragments
    const wantOf = (c: number) => (c < mn ? mn : c);
    for (const day of days.slice(n - buffer)) {
      if (carry < 15) break;
      carry -= placeDay(day, wantOf(carry));
    }
    // still left (a later day had no room, e.g. a deadline early tomorrow): any earlier day that has room takes it
    for (const day of days) {
      if (carry < mn) break;
      carry -= placeDay(day, carry);
    }
    if (carry >= 15 && carry < mn) {
      for (const day of days) {
        const got = placeDay(day, mn);
        if (got) { carry -= got; break; }
      }
    }
    if (carry >= 15) unplaced[t.id] = round15(carry);
  }

  // reasons come from the actual constraints used
  for (const { s, t, ctx, idx, of } of created) {
    const own = kept.filter((x) => x.taskId === t.id && isActive(x)).sort((a, b) => a.start - b.start);
    const isLast = own[own.length - 1]?.id === s.id;
    const daysEarly = daysBetween(dayOf(s.start, p), dayOf(t.deadline - 1, p));
    const spreadDays = new Set(own.map(keyOf)).size;
    const dayLoad = load.get(keyOf(s)) ?? 0;
    const dayCap = cap(dayOf(s.start, p));
    if (t.sessions && idx) s.reason = `Session ${idx} of ${of ?? t.sessions}, as you chose. Spread so no day goes over ${fmtDur(p.dailyLimit)}.`;
    else if (idx && of) s.reason = `Session ${idx} of ${of}. ${fmtDur(lenMin(s))} is a good length for ${t.type === "routine" ? "quick jobs" : t.type === "learning" ? "learning" : "focus work"}.`;
    else if (ctx.fullBefore != null) s.reason = `${WD_LONG[weekday(ctx.fullBefore)]} was full: ${fmtDur(cap(ctx.fullBefore))} of ${fmtDur(cap(ctx.fullBefore))} planned.`;
    else if (isLast && daysEarly >= 1 && own.length > 1) s.reason = `Finishes ${WD_LONG[weekday(dayOf(s.start, p))]}, ${daysEarly} day${daysEarly > 1 ? "s" : ""} before the deadline.`;
    else if (ctx.preferred) s.reason = `${p.chronotype === "evening" ? "Evening" : "Morning"} is your best time for focus work.`;
    else if (spreadDays > 1) s.reason = `Spread over ${spreadDays} days so no day goes over ${fmtDur(p.dailyLimit)}.`;
    else {
      const day = dayOf(s.start, p), afterWork = partOfDay(s.start) === "Evening" && p.workDays.includes(weekday(day)) && s.start >= atMinutes(day, p.workEnd);
      s.reason = afterWork ? "Your next free time after work." : "Your next free time.";
    }
    s.more = [
      `This day: ${fmtDur(dayLoad)} of ${fmtDur(dayCap)} planned.`,
      `Due ${WD_LONG[weekday(t.deadline - 1)]}; ${spreadDays} day${spreadDays > 1 ? "s" : ""} of work, finishing early when possible.`,
      `Sleep and fixed times are never used.`,
      `${Math.round(p.reservePct * 100)}% of free time stays open for surprises.`,
    ];
  }

  return { sessions: kept.sort((a, b) => a.start - b.start), unplaced };
}

const heldMin = (t: Task, sessions: Session[]) => t.doneMin + sessions.filter((s) => s.taskId === t.id && isActive(s)).reduce((a, s) => a + lenMin(s), 0);

/**
 * The other tasks as they stand: one that has its own hours but not all of its margin stops asking for the rest, so a
 * missing margin never takes a place this task could use. Only for working out a plan; the margins are not saved.
 */
function settled(inp: PlanInput, taskId: string): PlanInput {
  return { ...inp, tasks: inp.tasks.map((t) => {
    const held = heldMin(t, inp.sessions);
    return t.id === taskId || t.done || held < ownTime(t) || held >= corrected(t) ? t : { ...t, margin: held - t.estimate };
  }) };
}

export interface Trimmed { sessions: Session[]; /** the user's own minutes that still have no place */ left: number; /** whose margin got shorter */ from: string[]; /** sessions that were only margin, now gone */ gone: string[] }

/**
 * A margin never blocks hours the user asked for. When a task's own hours don't fit, the margins of other tasks give way,
 * a little at a time and from the one with the most to spare, and only as much as is needed. No session moves, and no
 * task goes below its own hours. Pinned, started and very near sessions stay as they are. Null when it would not help.
 */
export function trimMargins(inp: PlanInput, taskId: string): Trimmed | null {
  const task = inp.tasks.find((t) => t.id === taskId);
  if (!task) return null;
  const x = ownTime(task) < corrected(task) ? { ...task, margin: 0 } : task;
  const others = inp.tasks.filter((t) => t.id !== taskId && !t.done);
  const run = (sessions: Session[]) => planAll(settled({ ...inp, tasks: inp.tasks.map((t) => (t.id === taskId ? x : t)), sessions }, taskId), { keepExisting: true });
  const left = (r: PlanResult) => r.unplaced[taskId] ?? 0;
  const free = (s: Session) => s.state === "planned" && !s.pinned && s.start >= inp.now + FREEZE_MIN * MIN && s.start < task.deadline;

  let now = inp.sessions, best = run(now);
  const tried = new Set<string>(), cut = new Map<string, Session>();
  for (let i = 0; i < MAX_TRIES * 2 && left(best); i++) {
    // the next bit of margin: a whole session when it is all margin, else up to half an hour off its end
    const next = others.map((t) => ({ t, spare: floor15(heldMin(t, now) - ownTime(t)) })).filter((o) => o.spare >= 15)
      .sort((a, b) => b.spare - a.spare || b.t.deadline - a.t.deadline)
      .flatMap(({ t, spare }) => now.filter((s) => s.taskId === t.id && free(s) && !tried.has(s.id)).sort((a, b) => b.start - a.start)
        .map((s) => ({ s, by: lenMin(s) <= spare ? lenMin(s) : Math.min(spare, 30, floor15(lenMin(s) - minLen(t.type))) })))
      .find((o) => o.by >= 15);
    if (!next) break;
    const { s, by } = next;
    const less = now.flatMap((o) => (o.id !== s.id ? [o] : by >= lenMin(s) ? [] : [{ ...o, end: o.end - by * MIN }]));
    const r = run(less);
    if (left(r) > left(best)) { tried.add(s.id); continue; }
    if (!cut.has(s.id)) cut.set(s.id, inp.sessions.find((o) => o.id === s.id)!);
    now = less; best = r;
  }
  if (left(best) >= ownShort(task, inp.sessions)) return null;
  // give back what turned out not to be needed
  for (const [id, s] of [...cut]) {
    const back = [...now.filter((o) => o.id !== id), s], r = run(back);
    if (left(r) <= left(best) && r.sessions.some((o) => o.id === id)) { now = back; best = r; cut.delete(id); }
  }
  const stay = new Set(best.sessions.map((s) => s.id));
  return { sessions: best.sessions, left: left(best), from: [...new Set([...cut.values()].map((s) => s.taskId))], gone: [...cut.keys()].filter((id) => !stay.has(id)) };
}

/** After a re-plan: tasks whose own hours have no place get the time that other tasks only hold as margin, the soonest due first. */
export function ownHoursFirst(inp: PlanInput, plan: PlanResult): PlanResult & { gone: Set<string> } {
  let { sessions, unplaced } = plan;
  const gone = new Set<string>();
  for (const t of inp.tasks.filter((x) => !x.done && (unplaced[x.id] ?? 0) > 0).sort((a, b) => a.deadline - b.deadline)) {
    if (!ownShort(t, sessions)) continue;
    const r = trimMargins({ ...inp, sessions }, t.id);
    if (!r) continue;
    sessions = r.sessions; unplaced = { ...unplaced, [t.id]: r.left };
    r.gone.forEach((id) => gone.add(id));
  }
  return { sessions, unplaced, gone };
}

/**
 * Make room for a task that does not fit: sessions of tasks due later give way, as few as possible.
 * Pinned, started and very near sessions never move, nor do sessions of urgent tasks, and no other task may
 * lose planned time (with `yieldLater`, only tasks due sooner are protected). Null when moving things would not help.
 */
export function makeRoom(inp: PlanInput, taskId: string, opts: { /** tasks due later may lose time (earliest deadline first); never tasks due sooner */ yieldLater?: boolean } = {}): { sessions: Session[]; unplaced: number; moved: Move[] } | null {
  inp = settled(inp, taskId);
  const task = inp.tasks.find((t) => t.id === taskId);
  if (!task) return null;
  const frozen = inp.now + FREEZE_MIN * MIN;
  const free = (s: Session) => s.state === "planned" && !s.pinned && s.start >= frozen;
  const base = planAll(inp, { keepExisting: true });
  const others = inp.tasks.filter((t) => t.id !== taskId && !t.done);
  // the tasks that must not lose time: all of them, or with yieldLater only those due no later than this one
  const protect = opts.yieldLater ? others.filter((t) => t.deadline <= task.deadline) : others;
  // only the user's own hours may take time from other tasks, never the margin
  const spare = opts.yieldLater ? corrected(task) - ownTime(task) : 0;
  const left = (r: PlanResult) => Math.max(0, (r.unplaced[taskId] ?? 0) - spare);
  const harmless = (r: PlanResult) => protect.every((t) => (r.unplaced[t.id] ?? 0) <= (base.unplaced[t.id] ?? 0));
  // the task's own sessions are placed again too, so it is not left in pieces around the old plan
  const fixed = inp.sessions.filter((s) => s.taskId !== taskId || !free(s));
  const without = (gone: Set<string>) => planAll({ ...inp, sessions: fixed.filter((s) => !gone.has(s.id)) }, { keepExisting: true });

  const due = new Map(others.filter((t) => !t.urgent && t.deadline > task.deadline).map((t) => [t.id, t.deadline]));
  const candidates = fixed.filter((s) => due.has(s.taskId) && free(s) && s.start < task.deadline)
    .sort((a, b) => due.get(b.taskId)! - due.get(a.taskId)! || b.start - a.start)
    .slice(0, MAX_TRIES);
  const gone = new Set<string>();
  let best = without(gone);
  if (!harmless(best)) return null;
  for (const s of candidates) {
    if (!left(best)) break;
    gone.add(s.id);
    const r = without(gone);
    if (harmless(r) && left(r) <= left(best)) best = r;
    else gone.delete(s.id);
  }
  if (left(best) >= left(base)) return null;
  // put back every session whose move turned out not to be needed
  for (const id of [...gone]) {
    gone.delete(id);
    const r = without(gone);
    if (harmless(r) && left(r) <= left(best)) best = r;
    else gone.add(id);
  }
  // a session that ended up at the same time did not move: keep its identity
  const same = new Map(inp.sessions.map((s) => [`${s.taskId} ${s.start} ${s.end} ${s.state}`, s]));
  const sessions = best.sessions.map((s) => same.get(`${s.taskId} ${s.start} ${s.end} ${s.state}`) ?? s);
  const moved = diffPlans(inp.sessions, sessions, inp.tasks, inp.now).filter((m) => m.taskId !== taskId)
    .map((m) => ({ ...m, why: `Made room for ${task.title}, which is due sooner.` }));
  return { sessions, unplaced: best.unplaced[taskId] ?? 0, moved };
}

/**
 * The plan with another margin for one task (undefined = HALO's usual one). Sessions stay where they are when nothing
 * has to go; the task is split again only when it needs less than what is planned, or when that places more of it.
 */
export function planMargin(inp: PlanInput, task: Task, margin?: number): { task: Task; plan: PlanResult } {
  const { margin: _old, ...rest } = task;
  const t: Task = margin == null ? rest : { ...rest, margin };
  const input = { ...inp, tasks: inp.tasks.map((x) => (x.id === t.id ? t : x)) };
  const again = () => planAll({ ...input, sessions: splitAgain(inp.sessions, t.id, inp.now) }, { keepExisting: true });
  const planned = inp.sessions.filter((s) => s.taskId === t.id && isActive(s)).reduce((a, s) => a + lenMin(s), 0);
  if (t.doneMin + planned - corrected(t) >= 15) return { task: t, plan: again() };
  const same = planAll(input, { keepExisting: true });
  const short = same.unplaced[t.id] ?? 0;
  if (!short) return { task: t, plan: same };
  const other = again();
  return { task: t, plan: (other.unplaced[t.id] ?? 0) < short ? other : same };
}

/** Compare two plans and list the sessions that moved (pairs removed and new sessions of the same task). */
export function diffPlans(before: Session[], after: Session[], tasks: Task[], now: number, busy?: Interval[]): Move[] {
  const afterIds = new Set(after.map((s) => s.id));
  const beforeIds = new Set(before.map((s) => s.id));
  const removed = before.filter((s) => isActive(s) && s.start >= now && !afterIds.has(s.id));
  const added = after.filter((s) => isActive(s) && !beforeIds.has(s.id));
  const used = new Set<string>();
  const title = (id: string) => tasks.find((t) => t.id === id)?.title ?? "Task";
  return removed.map((r) => {
    const a = added.find((x) => x.taskId === r.taskId && !used.has(x.id));
    if (a) used.add(a.id);
    const busyHit = busy?.some(([b0, b1]) => overlap(r.start, r.end, b0, b1));
    const why = busyHit
      ? `${WD_LONG[weekday(r.start)]} ${partOfDay(r.start).toLowerCase()} is now busy.`
      : a?.reason || "It no longer fits before the deadline.";
    return { taskId: r.taskId, title: title(r.taskId), oldId: r.id, newId: a?.id, from: r.start, fromEnd: r.end, to: a?.start, toEnd: a?.end, why };
  });
}

/** "Move 9 sessions to make room": whose they are (up to three names) and that they stay in time (makeRoom made sure of it). */
function roomWay(inp: PlanInput, room: { sessions: Session[]; unplaced: number; moved: Move[] }): FitOption {
  const moves = [...room.moved].sort((a, b) => a.from - b.from);
  const tasks = inp.tasks.filter((t) => moves.some((m) => m.taskId === t.id)), many = tasks.length > 1;
  const inTime = tasks.every((t) => !t.open && !ownShort(t, room.sessions));
  const names = tasks.slice(0, tasks.length > 3 ? 2 : 3).map((t) => t.title), more = tasks.length - names.length;
  const last = more ? `${more} more` : many ? names.pop() : null;
  return {
    id: "room", title: `Move ${moves.length} session${moves.length === 1 ? "" : "s"} to make room`, moves,
    cost: `From ${names.join(", ")}${last ? ` and ${last}` : ""}. ${inTime ? `Still before ${many ? "their deadlines" : "its deadline"}.` : "No other task loses planned time."}${room.unplaced ? ` ${fmtDur(room.unplaced)} still won't fit.` : ""}`,
    ...(room.unplaced ? { left: room.unplaced } : {}),
  };
}

/**
 * Ways to make a task fit when the plan comes up short. Each option is checked by re-planning; one
 * that helps but is not enough by itself comes last and says what is left.
 */
export function fitOptions(inp: PlanInput, task: Task, shortfall: number): FitOption[] {
  inp = settled(inp, task.id);
  const earliest = ceilTo(inp.now + 15 * MIN, 15);
  const first = dayOf(earliest, inp.profile);
  const n = daysBetween(first, dayOf(task.deadline - 1, inp.profile)) + 1;
  const days = Array.from({ length: Math.max(0, n) }, (_, i) => addDays(first, i));
  const p = inp.profile;
  const out: FitOption[] = [], partly: FitOption[] = [];
  const cap = (d: number) => dayCapacity(d, inp).capacity;
  const still = (min: number) => (min ? ` ${fmtDur(min)} still won't fit.` : "");
  // what is left without a place when these days are opened longer: the new time is for this task first
  const left = (ov: Record<string, number>) => planAll({ ...inp, overrides: { ...inp.overrides, ...ov } }, { keepExisting: true, first: task.id }).unplaced[task.id] ?? 0;

  // the margin gives way before anything else: only as much as needed, and never the user's own hours
  const own = ownTime(task), full = corrected(task);
  const keep = (total: number) => (total <= own ? 0 : total - task.estimate);   // the margin with which the task needs `total`
  const holds = (total: number) => !(planMargin(inp, task, keep(total)).plan.unplaced[task.id] > 0);
  const marginOnly = own < full && holds(own);
  if (marginOnly) {
    let total = Math.max(own, floor15(full - Math.max(15, shortfall)));   // what already has a place: nothing has to move
    while (total > own && !holds(total)) total -= 15;
    if (total > own) out.push({ id: "trim", title: `Trim the margin to ${fmtDur(keep(total))}`, cost: "Everything fits. A little less room if it runs over.", margin: keep(total) });
    out.push({ id: "bare", title: "Leave the margin out", cost: `Just your ${fmtDur(task.estimate)}. Nothing spare if it runs over.`, margin: 0 });
  }

  // sessions of tasks due later can give way
  const room = makeRoom(inp, task.id);
  if (room?.moved.length) (room.unplaced ? partly : out).push(roomWay(inp, room));

  const workable = days.filter((d) => !p.restDays.includes(weekday(d)) && cap(d) > 0);
  /** The least extra time on every work day that gives `short` minutes a place, next to what a rest day already takes. */
  const stretch = (short: number, rest: Record<string, number> = {}) => {
    if (!workable.length) return null;
    const each = round15(Math.ceil(short / workable.length / 15) * 15);
    for (const per of new Set([30, 60, 90, 120].map((extra) => Math.max(extra, each)))) {
      const ov = { ...rest, ...Object.fromEntries(workable.map((d) => [dayKey(d), cap(d) + per])) };
      if (!left(ov)) return { ov, from: fmtDur(cap(workable[0])), to: fmtDur(cap(workable[0]) + per) };
    }
    return null;
  };
  const longer = stretch(shortfall);
  if (longer) {
    const names = workable.length <= 3 ? workable.map((d) => WD_LONG[weekday(d)].slice(0, 3)).join(", ") : `${workable.length} days`;
    out.push({ id: "longer", title: `Make ${names} longer`, cost: `Raises ${workable.length > 1 ? "each day" : "the day"} from ${longer.from} to ${longer.to}.`, overrides: longer.ov });
  }

  // a rest day, used once and for no more than a normal day's work, on top of what is planned there already
  const most = Math.max(240, p.dailyLimit), need = Math.ceil(shortfall / 15) * 15;
  const open = (d: number, min: number) => ({ [dayKey(d)]: cap(d) + min });
  const restWay = (d: number, min: number) => {
    const on = inp.sessions.filter((s) => s.state !== "moved" && dayOf(s.start, p) === d).reduce((a, s) => a + lenMin(s), 0);
    const name = WD_LONG[weekday(d)], date = daysBetween(first, d) > 6 ? ` ${new Date(d).getDate()} ${MONTHS[new Date(d).getMonth()]}` : "";
    return { id: "rest", title: `Work ${fmtDur(min)}${on ? " more" : ""} on ${name}${date}`, cost: on ? `${name} is your rest day, with ${fmtDur(on)} planned already.` : `${name} is your rest day. This uses it once.`, overrides: open(d, min) };
  };
  const rests = days.filter((d) => p.restDays.includes(weekday(d)) && cap(d) < most).slice(0, 3);
  // 15 minutes more when a short remainder has to become one useful session
  const enough = rests.flatMap((d) => [need, need + 15].filter((min) => cap(d) + min <= most).map((min) => ({ d, min }))).find(({ d, min }) => !left(open(d, min)));
  if (enough) out.push(restWay(enough.d, enough.min));
  else if (!marginOnly) {
    // one rest day is not enough: longer days come with it, or it goes as far as it can
    const best = rests.map((d) => ({ d, min: shortfall - left(open(d, most - cap(d))) })).sort((a, b) => b.min - a.min)[0];
    if (best && best.min >= 15) {
      const way = restWay(best.d, best.min), rem = left(way.overrides), both = stretch(rem, way.overrides);
      if (both) out.push({ ...way, title: `${way.title} + longer days`, cost: `${way.cost} The other days go from ${both.from} to ${both.to}.`, overrides: both.ov });
      else partly.push({ ...way, cost: way.cost + still(rem), left: rem });
    }
  }
  // a short task that is due very soon can still be done if the user starts right away
  const now = startNowSession(inp, task);
  if (now) out.splice(marginOnly ? out.findIndex((o) => o.id === "bare") + 1 : 0, 0, { id: "now", title: "Do it now", cost: `Starts a ${fmtDur(lenMin(now))} session right away, until ${fmtTime(now.end)}.`, startNow: true });
  // move the deadline: the earliest later day on which the whole task fits (checked by re-planning)
  if (!now) {
    for (let extra = 1; extra <= 30; extra++) {
      const deadline = addDays(task.deadline, extra);
      const moved = { ...task, deadline };
      const r = planAll({ ...inp, tasks: inp.tasks.map((t) => (t.id === task.id ? moved : t)) }, { keepExisting: true });
      if (!(r.unplaced[task.id] > 0)) {
        out.push({ id: "deadline", title: `Move the deadline to ${WD_LONG[weekday(deadline)].slice(0, 3)} ${new Date(deadline).getDate()} ${MONTHS[new Date(deadline).getMonth()]}`, cost: `${extra} day${extra > 1 ? "s" : ""} later. Only if the deadline can move.`, deadline });
        break;
      }
    }
  }
  // last resort: stay up later tonight, only as late as needed (30-minute steps, at most until 4:00), and only when
  // nothing else gets the work done in time. A dated exception: the next night is back to normal.
  if (!out.some((o) => o.id !== "deadline") && !p.restDays.includes(weekday(first)) && !p.late) {
    for (let until = bedOf(p) + 30; until <= LATE_MAX; until += 30) {
      const late = { day: dayKey(first), until };
      const extra = until - bedOf(p);
      const r = planAll({ ...inp, profile: { ...p, late } }, { keepExisting: true, first: task.id });
      if (!(r.unplaced[task.id] > 0)) {
        out.push({ id: "late", title: `Stay up until ${fmtTime(atMinutes(first, until))} tonight`, cost: `Only tonight. Tomorrow starts ${fmtDur(extra)} later and is planned lighter.`, late });
        break;
      }
    }
  }
  // the user's own hours don't fit: they can also go part of the way, or go on with what does
  if (!marginOnly) out.push(...partly, { id: "risk", title: "Plan what fits for now", cost: `${fmtDur(shortfall)} stays unplanned and the task shows "At risk".`, acceptRisk: true, left: shortfall });
  if (out.length > 1) out[0].recommended = true;
  return out;
}

/**
 * "Do it now": a session that starts this minute and ends before the deadline,
 * outside sleep, work, fixed plans and other sessions. Null when that is not possible.
 */
export function startNowSession(inp: PlanInput, task: Task): Session | null {
  const start = Math.ceil(inp.now / MIN) * MIN;
  const need = Math.max(15, corrected(task) - task.doneMin);
  const end = start + need * MIN;
  if (end > task.deadline || need > SESSION_LEN[task.type].max) return null;
  const day = dayOf(start, inp.profile);
  const [, a1] = awakeOf(day, inp.profile);
  if (end > a1) return null;
  if (blocksNear(day, inp.profile, inp.commitments).some((b) => overlap(start, end, b.start, b.end))) return null;
  if (inp.sessions.some((s) => isActive(s) && overlap(start, end, s.start, s.end))) return null;
  return { id: newId(), taskId: task.id, start, end, state: "started", reason: "You chose to do it now.", more: [] };
}

/** When a fixed time is there in the coming days, starting with one from yesterday that still runs. */
export function busyIntervalsFor(c: Commitment, from: number, days = 14): Interval[] {
  const out: Interval[] = [];
  for (let i = c.end > 1440 ? -1 : 0; i < days; i++) {
    const d = addDays(startOfDay(from), i);
    const on = c.date ? c.date === dayKey(d) : c.days.includes(weekday(d));
    if (on) out.push([atMinutes(d, c.start), atMinutes(d, c.end)]);
  }
  return out;
}

/**
 * A new fixed time or day off wins over an older pin: planned sessions inside it lose their pin, so the planner can
 * move them out (a pin is never a reason to plan over something the user just said is busy).
 */
export function unpinInside(sessions: Session[], busy: Interval[]): Session[] {
  return sessions.map((s) => (s.pinned && s.state === "planned" && busy.some(([b0, b1]) => overlap(s.start, s.end, b0, b1)) ? { ...s, pinned: false } : s));
}

/* ---------------- moving one session by hand ---------------- */

export interface Slot { start: number; end: number; over: boolean }
export interface SlotDay { day: number; load: number; cap: number; rest: boolean; slots: Slot[] }

/**
 * Every start time a session could move to, day by day up to its task's deadline.
 * Sleep, work, fixed plans and other sessions (with a break around them) are never offered.
 * Times that would push a day past its limit are kept but marked `over`: the user decides, HALO warns.
 */
export function moveSlots(inp: PlanInput, id: string, stepMin = 30): SlotDay[] {
  const x = inp.sessions.find((s) => s.id === id);
  const t = x && inp.tasks.find((k) => k.id === x.taskId);
  if (!x || !t) return [];
  const len = x.end - x.start;
  const earliest = ceilTo(inp.now + 15 * MIN, 15);
  const others = inp.sessions.filter((s) => s.id !== id && isActive(s));
  const out: SlotDay[] = [];
  for (let day = dayOf(earliest, inp.profile); day < t.deadline; day = addDays(day, 1)) {
    const { capacity, rest } = dayCapacity(day, inp);
    const mine = others.filter((s) => dayOf(s.start, inp.profile) === day);
    const load = mine.reduce((a, s) => a + lenMin(s), 0);
    const [a0, a1] = awakeOf(day, inp.profile);
    const lo = Math.max(a0, earliest);
    const hi = Math.min(a1, t.deadline);
    const slots: Slot[] = [];
    if (hi - lo >= len) {
      const cuts: Interval[] = [...cutsOn(day, inp.profile, inp.commitments), ...mine.map((s) => [s.start - BREAK_MIN * MIN, s.end + BREAK_MIN * MIN] as Interval)];
      for (const [s, e] of subtract([[lo, hi]], cuts)) {
        const first = ceilTo(s, 15);
        for (let st = first; st + len <= e; st = st === first ? ceilTo(first + MIN, stepMin) : st + stepMin * MIN) {
          if (st !== x.start) slots.push({ start: st, end: st + len, over: load + len / MIN > capacity });   // where it is now is not a move
        }
      }
    }
    out.push({ day, load, cap: capacity, rest, slots });
  }
  return out;
}

/** Input for an automatic move: the session is dropped and its old time is blocked, so it really moves somewhere else. */
export function autoMoveInput(inp: PlanInput, id: string): PlanInput {
  const ses = inp.sessions.find((x) => x.id === id);
  if (!ses) return inp;
  const day = startOfDay(ses.start);
  const block: Commitment = { id: "__was-here", title: "", days: [], date: dayKey(day), start: (ses.start - day) / MIN, end: (ses.end - day) / MIN };
  return { ...inp, commitments: [...inp.commitments, block], sessions: inp.sessions.map((x) => (x.id === id ? { ...x, state: "moved" as const, pinned: false } : x)) };
}

/** The slot HALO would pick itself: the same re-plan the automatic Move uses. */
export function bestMove(inp: PlanInput, id: string): Session | null {
  const ses = inp.sessions.find((x) => x.id === id);
  if (!ses) return null;
  const r = planAll(autoMoveInput(inp, id), { keepExisting: true });
  return r.sessions.find((x) => x.taskId === ses.taskId && isActive(x) && !inp.sessions.some((o) => o.id === x.id)) ?? null;
}
