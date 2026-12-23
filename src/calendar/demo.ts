/*
  A pretend Google account for the web preview, the demo tools and tests: four calendars with a believable
  fortnight of events around the day it was connected, including every awkward case (all day, free, maybe,
  repeating, long, past midnight, a shared calendar). HALO's own calendar is kept here too, so "show on your
  calendar" can be tried without Google. Saved through `store`, so a reload keeps it.
*/
import { addDays, atMinutes, dayKey, startOfDay, weekday } from "../engine/time";
import { HALO_MARK, type GCalendar, type GEvent } from "./normalize";
import { CalError, type CalendarSource } from "./source";

export const DEMO_ACCOUNT = "you@example.com";
const HALO_ID = "halo-demo";

interface DemoState { base: number; halo: GEvent[] | null; n: number; /** events added from the demo tools */ extra?: (GEvent & { cal: string })[] }

export interface DemoStore { read(): string | undefined; write(v: string): void }

const CALS: GCalendar[] = [
  { id: "personal", summary: DEMO_ACCOUNT, summaryOverride: "Personal", backgroundColor: "#2E9E6A", primary: true, accessRole: "owner" },
  { id: "work", summary: "Work", backgroundColor: "#3F6FD9", accessRole: "owner" },
  { id: "family", summary: "Family", backgroundColor: "#E07B39", accessRole: "reader" },
  { id: "holidays", summary: "Holidays in Bangladesh", backgroundColor: "#8E63CE", accessRole: "reader" },
];

const iso = (ms: number) => new Date(ms).toISOString();

/** The demo events, around the day the demo calendar was connected. */
export function demoEvents(base: number): (GEvent & { cal: string })[] {
  const day = (i: number) => addDays(startOfDay(base), i);
  const timed = (cal: string, id: string, title: string, i: number, from: number, to: number, more: Partial<GEvent> = {}) =>
    ({ cal, id, summary: title, status: "confirmed", start: { dateTime: iso(atMinutes(day(i), from)) }, end: { dateTime: iso(to > from ? atMinutes(day(i), to) : atMinutes(day(i + 1), to)) }, ...more });
  const allDay = (cal: string, id: string, title: string, i: number, days = 1, more: Partial<GEvent> = {}) =>
    ({ cal, id, summary: title, status: "confirmed", start: { date: dayKey(day(i)) }, end: { date: dayKey(day(i + days)) }, transparency: "transparent", ...more });
  const out: (GEvent & { cal: string })[] = [
    timed("personal", "mum", "Call with Mum", 0, 20 * 60 + 30, 21 * 60),
    timed("work", "client", "Client call", 1, 18 * 60, 18 * 60 + 45),
    timed("work", "review", "Project review", 2, 17 * 60 + 30, 18 * 60 + 30),
    allDay("personal", "bday", "Ayesha's birthday", 2),
    timed("personal", "dentist", "Dentist", 3, 18 * 60, 19 * 60),
    timed("personal", "dinner", "Dinner with Ayesha", 5, 19 * 60 + 30, 21 * 60 + 30, { status: "tentative" }),
    timed("personal", "movie", "Movie night", 6, 22 * 60, 30),   // runs past midnight
    timed("work", "offsite", "Team offsite", 8, 9 * 60, 17 * 60),   // a long block
    allDay("holidays", "holiday", "Public holiday", 12),
  ];
  // repeating: badminton every week on the same weekday (shown as free), family dinner on Sundays, a daily stand-up
  const badDay = 4;
  for (let w = 0; w < 9; w++) {
    out.push(timed("personal", `bad${w}`, "Badminton with Sam", badDay + w * 7, 19 * 60, 20 * 60 + 30, { transparency: "transparent", recurringEventId: "badminton" }));
  }
  for (let i = 0; i < 60; i++) {
    const wd = weekday(day(i));
    if (wd === 0) out.push(timed("family", `fam${i}`, "Family dinner", i, 19 * 60, 21 * 60, { recurringEventId: "famdinner" }));
    if (wd >= 1 && wd <= 5) out.push(timed("work", `stand${i}`, "Team stand-up", i, 9 * 60 + 30, 9 * 60 + 45, { recurringEventId: "standup" }));
  }
  return out;
}

const overlaps = (g: GEvent, from: number, to: number) => {
  const s = g.start?.dateTime ? Date.parse(g.start.dateTime) : new Date(`${g.start?.date}T00:00`).getTime();
  const e = g.end?.dateTime ? Date.parse(g.end.dateTime) : new Date(`${g.end?.date}T00:00`).getTime();
  return s < to && e > from;
};

/** Demo tools: a meeting lands on the Work calendar (as if someone sent an invite). */
export function demoAddEvent(store: DemoStore, start: number, end: number, title: string): boolean {
  let st: DemoState;
  try { st = JSON.parse(store.read() || "null"); } catch { return false; }
  if (!st || typeof st.base !== "number") return false;
  const n = (st.extra?.length ?? 0) + 1;
  const ev = { cal: "work", id: `x${n}`, summary: title, start: { dateTime: new Date(start).toISOString() }, end: { dateTime: new Date(end).toISOString() } };
  store.write(JSON.stringify({ ...st, extra: [...(st.extra ?? []), ev] }));
  return true;
}

export function demoSource(store: DemoStore, now: () => number): CalendarSource {
  const read = (): DemoState => { try { const v = JSON.parse(store.read() || "null"); if (v && typeof v.base === "number") return v; } catch { /* reset */ } return { base: now(), halo: null, n: 0 }; };
  const write = (st: DemoState) => store.write(JSON.stringify(st));
  const halo = () => { const st = read(); if (!st.halo) throw new CalError("gone"); return st; };
  return {
    async signIn() { write({ base: now(), halo: null, n: 0 }); return { account: DEMO_ACCOUNT, canWrite: true }; },
    async resume() { return true; },
    async signOut() { store.write(""); },
    async calendars() { const st = read(); return st.halo ? [...CALS, { id: HALO_ID, summary: "HALO", description: HALO_MARK, accessRole: "owner", backgroundColor: "#17797A" }] : CALS; },
    async events(calId, from, to) {
      const st = read();
      if (calId === HALO_ID) { if (!st.halo) throw new CalError("gone"); return st.halo.filter((g) => overlaps(g, from, to)); }
      return [...demoEvents(st.base), ...(st.extra ?? [])].filter((g) => g.cal === calId && overlaps(g, from, to)).map(({ cal: _cal, ...g }) => g);
    },
    async makeCalendar() { const st = read(); write({ ...st, halo: st.halo ?? [] }); return HALO_ID; },
    async removeCalendar() { const st = read(); write({ ...st, halo: null }); },
    async insert(_cal, b) { const st = halo(); write({ ...st, n: st.n + 1, halo: [...st.halo!, { id: `h${st.n + 1}`, summary: b.summary, start: b.start, end: b.end, extendedProperties: { private: { halo: b.key } } }] }); },
    async patch(_cal, id, b) {
      const st = halo();
      if (!st.halo!.some((g) => g.id === id)) throw new CalError("gone");
      write({ ...st, halo: st.halo!.map((g) => (g.id === id ? { ...g, summary: b.summary, start: b.start, end: b.end } : g)) });
    },
    async remove(_cal, id) { const st = halo(); write({ ...st, halo: st.halo!.filter((g) => g.id !== id) }); },
  };
}
